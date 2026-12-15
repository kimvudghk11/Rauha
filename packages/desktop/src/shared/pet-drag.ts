import type { PetPoint } from './desk-pet.js';

/** 이만큼(px) 움직이면 클릭이 아니라 끌기로 본다 */
export const DRAG_START_PX = 4;

export const isDragMove = (from: PetPoint, to: PetPoint): boolean => Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_START_PX;

export const passesMouseThrough = (overPet: boolean, held: boolean): boolean => !overPet && !held;
