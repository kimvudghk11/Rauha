/**
 * 맥 맨 앞 창 읽기: 30초마다 JXA(osascript) 한 번. 앱 이름은 NSWorkspace(권한 없이), 창 제목은 CGWindowList
 * (화면 기록 권한이 있어야 채워진다. 없으면 빈 제목 → 앱 이름만 남는다).
 */
import { execFile } from 'node:child_process';
import { projectEnv } from '@rauha/core';
import type { ForegroundReader } from './activity-recorder.js';

const JXA = `
ObjC.import('AppKit');
ObjC.import('CoreGraphics');
function run() {
  var app = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  var name = app.isNil() ? '' : ObjC.unwrap(app.localizedName);
  var pid = app.isNil() ? -1 : app.processIdentifier;
  var title = '';
  try {
    var list = ObjC.castRefToObject($.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, $.kCGNullWindowID));
    for (var i = 0; i < list.count; i++) {
      var w = list.objectAtIndex(i);
      if (ObjC.unwrap(w.objectForKey('kCGWindowOwnerPID')) === pid && ObjC.unwrap(w.objectForKey('kCGWindowLayer')) === 0) {
        title = ObjC.unwrap(w.objectForKey('kCGWindowName')) || '';
        break;
      }
    }
  } catch (e) {}
  return JSON.stringify({ app: name, title: title });
}
`;

export function macForegroundReader(): ForegroundReader {
  return {
    read: () =>
      new Promise((resolve, reject) => {
        execFile('osascript', ['-l', 'JavaScript', '-e', JXA], { timeout: 8000, env: projectEnv(), encoding: 'utf8' }, (error, stdout) => {
          if (error !== null) return reject(error);
          try {
            resolve(JSON.parse(stdout.trim()) as unknown);
          } catch {
            reject(new Error('창 읽기 결과를 읽지 못했어요.'));
          }
        });
      }),
    stop: () => undefined,
  };
}
