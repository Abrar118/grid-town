// Pre-rendered 3D Blender Cycles sprites for Campaign resources, town stats and Arcade chests.
import type { Res } from '../../campaign/types';
import { STAT_ICONS, spriteImg } from '../frame/icons';
import chestClosed from '../frame/chest-closed.webp';
import chestOpen from '../frame/chest-open.webp';
import cpFood from '../frame/cp-food.webp';
import cpWood from '../frame/cp-wood.webp';
import cpGoods from '../frame/cp-goods.webp';
import cpIdeas from '../frame/cp-ideas.webp';
import cpPeople from '../frame/cp-people.webp';
import cpJoy from '../frame/cp-joy.webp';

export const RES_SPRITES: Record<Res, string> = {
  food: cpFood,
  wood: cpWood,
  goods: cpGoods,
  coins: STAT_ICONS.coin,
  ideas: cpIdeas,
};

export const CP_SPRITES = {
  people: cpPeople,
  joy: cpJoy,
  power: STAT_ICONS.power,
  coin: STAT_ICONS.coin,
  chestClosed,
  chestOpen,
} as const;

export const cpResImg = (res: Res, size = 20): string => spriteImg(RES_SPRITES[res], size, 'gt-cp-spr');
export const cpStatImg = (key: keyof typeof CP_SPRITES, size = 22): string => spriteImg(CP_SPRITES[key], size, 'gt-cp-spr');
