/**
 * Windows 맨 앞 창 읽기: 작은 PowerShell 하나를 띄워 두고, 한 줄을 보내면 {app,title} JSON 한 줄을 받는다(새 네이티브 모듈 없이).
 * 스크립트는 -EncodedCommand(UTF-16)로 넘기고 출력은 UTF-8 로 고정한다(한글 창 제목이 깨지지 않게).
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { projectEnv } from '@rauha/core';
import type { ForegroundReader } from './activity-recorder.js';

const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class RauhaFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint procId);
}
"@
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $h = [RauhaFg]::GetForegroundWindow()
  $sb = New-Object System.Text.StringBuilder 512
  [void][RauhaFg]::GetWindowText($h, $sb, 512)
  $procId = [uint32]0
  [void][RauhaFg]::GetWindowThreadProcessId($h, [ref]$procId)
  $name = ''
  try { $name = (Get-Process -Id $procId -ErrorAction Stop).ProcessName } catch {}
  [Console]::Out.WriteLine((@{ app = $name; title = $sb.ToString() } | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
}
`;

const READ_TIMEOUT_MS = 8000;

export function windowsForegroundReader(): ForegroundReader {
  let child: ChildProcessWithoutNullStreams | null = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], {
    windowsHide: true,
    env: projectEnv(),
  });
  let buffer = '';
  const waiting: ((line: string | null) => void)[] = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk;
    let at = buffer.indexOf('\n');
    while (at >= 0) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (line !== '') waiting.shift()?.(line);
      at = buffer.indexOf('\n');
    }
  });
  child.on('exit', () => {
    child = null;
    for (const w of waiting.splice(0)) w(null);
  });
  child.on('error', () => undefined);
  return {
    read: () =>
      new Promise((resolve, reject) => {
        const c = child;
        if (c === null) return reject(new Error('창 읽기가 멈췄어요.'));
        const timer = setTimeout(() => {
          const i = waiting.indexOf(done);
          if (i >= 0) waiting.splice(i, 1);
          reject(new Error('창 읽기가 응답하지 않아요.'));
        }, READ_TIMEOUT_MS);
        function done(line: string | null): void {
          clearTimeout(timer);
          if (line === null) return reject(new Error('창 읽기가 끝났어요.'));
          try {
            resolve(JSON.parse(line) as unknown);
          } catch {
            reject(new Error('창 읽기 결과를 읽지 못했어요.'));
          }
        }
        waiting.push(done);
        c.stdin.write('\n');
      }),
    stop: () => {
      child?.stdin.end();
      child?.kill();
      child = null;
    },
  };
}
