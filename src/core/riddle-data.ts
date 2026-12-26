import type { RiddleDef } from './levels';

/** Written by scripts/make-riddles.mjs: each riddle with one good answer. Do not edit by hand. */
export const RIDDLE_DATA: Record<number, RiddleDef & { goal: number; stars: [number, number, number] }> = {
  101: {"seed":1492,"goal":4,"stars":[17,24,30],"hand":["garden","cottage","garden","cottage","market"],"answer":[["garden",-2,2],["cottage",-1,1],["cottage",-1,2],["garden",0,1],["market",-2,1]]},
  102: {"seed":4661,"goal":2,"stars":[21,31,39],"hand":["farm","market","market","garden","cottage","cottage"],"answer":[["garden",-2,1],["cottage",-1,1],["cottage",-2,2],["market",-1,2],["market",0,1],["farm",-2,0]]},
  103: {"seed":78,"goal":4,"stars":[21,30,38],"hand":["market","cottage","farm","garden","cottage","farm"],"answer":[["garden",-2,0],["cottage",-1,-1],["cottage",-1,0],["market",0,-1],["farm",-2,2],["farm",-2,1]]},
  104: {"seed":956,"goal":3,"stars":[31,45,56],"hand":["cottage","garden","farm","cottage","cottage","garden"],"answer":[["garden",-1,-1],["cottage",-1,0],["cottage",0,-1],["farm",1,-1],["cottage",0,0],["garden",-1,1]]},
  105: {"seed":351,"goal":5,"stars":[25,37,46],"hand":["cottage","farm","quarry","garden","farm","smithy","cottage"],"answer":[["garden",-2,1],["cottage",-2,2],["cottage",-1,1],["farm",0,2],["farm",-1,2],["smithy",1,-1],["quarry",1,0]]},
  106: {"seed":4377,"goal":2,"stars":[25,37,46],"hand":["market","watchtower","quarry","cottage","fishinghut","lighthouse","fishinghut"],"answer":[["fishinghut",-2,4],["market",-2,3],["fishinghut",-3,4],["watchtower",-3,3],["lighthouse",-4,4],["cottage",-2,2],["quarry",2,0]]},
  107: {"seed":1584,"goal":7,"stars":[30,44,55],"hand":["market","garden","garden","farm","cottage","cottage","cottage"],"answer":[["garden",1,-1],["cottage",0,-1],["cottage",0,0],["cottage",1,-2],["farm",-1,0],["garden",0,-2],["market",-1,-1]]},
  108: {"seed":1872,"goal":3,"stars":[32,46,58],"hand":["garden","cottage","farm","cottage","market","garden","cottage"],"answer":[["garden",-2,0],["cottage",-1,-1],["cottage",-1,0],["market",0,-2],["cottage",0,-1],["garden",0,0],["farm",-2,2]]},
  109: {"seed":2286,"goal":2,"stars":[37,54,67],"hand":["inn","harbor","railstation","factory","chapel","tenement","market"],"answer":[["inn",-2,1],["market",-1,0],["harbor",-2,0],["tenement",0,-1],["railstation",0,0],["factory",1,-1],["chapel",-1,1]]},
  110: {"seed":1333,"goal":6,"stars":[30,44,55],"hand":["cottage","tenement","garden","tenement","factory","cottage","market"],"answer":[["garden",-2,2],["cottage",-1,1],["cottage",-1,2],["market",0,1],["tenement",0,0],["tenement",0,2],["factory",2,0]]},
  111: {"seed":1831,"goal":3,"stars":[39,56,70],"hand":["park","cottage","cottage","garden","hospital","school","solar"],"answer":[["garden",-1,0],["cottage",0,-1],["school",0,0],["park",1,-1],["solar",1,0],["cottage",-1,-1],["hospital",1,-2]]},
  112: {"seed":382,"goal":3,"stars":[41,60,75],"hand":["market","cottage","inn","garden","garden","cottage","cottage","market"],"answer":[["garden",-1,2],["cottage",-1,1],["cottage",0,1],["market",-1,0],["cottage",0,0],["garden",1,0],["market",-2,1],["inn",-2,0]]},
};
