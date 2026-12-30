// What a building's face is made of, for the detailed look (look/materials.js). A colour array of the town's palettes
// carries its kind as `s`, shades of it keep it (campusmodel.js), and the mesh builder writes it into every corner.
// Kinds: 0 painted, 1 lap boards, 2 brick, 3 render, 4 concrete block, 5 ribbed metal, 6 shingles, 7 flat roof,
// 8 glass (also every pane that lights up at night), 9 upright boards, 10 trim, 11 concrete and stone, 12 garden foliage,
// 13 brick and 14 render with even weathering.
// Without the detailed look the kinds are never read.
export const kinds = (list, s) => { for (const c of Array.isArray(list[0]) ? list : [list]) c.s = s; return list; };
export const as = (colour, s) => Object.assign([...colour], { s });
// a shop's own colour from its record: reddish and brown walls are brick, the others rendered
export const faced = c => as(c, c.s || (c[0] > c[1] * 1.18 && c[0] > c[2] * 1.3 ? 2 : 3));
