import type { ArchetypeKey } from '../store/configStore';
import type { BladeProfile, Form } from './forge';

// The per-type catalogue: named blade profiles (Geibig / Oakeshott) and Forms, each Form anchored to a
// surviving museum object. Forms use only the parts that exist
// today; Forms that need parts we do not have yet are listed at the end of this file.

const NBSP = ' ';
const c = (span: string) => `c.${NBSP}${span}`;
const wallace = (objectId: number) =>
  `https://wallacelive.wallacecollection.org/eMP/eMuseumPlus?service=ExternalInterface&module=collection&viewType=detailView&objectId=${objectId}`;

// The Form's gripNote where the original has lost its grip.
const GRIP_LOST = 'No grip survives on the original; the one here is a reconstruction.';

export const BLADE_PROFILES: Record<ArchetypeKey, BladeProfile[]> = {
  vikingSword: [
    // Ids hedeby / ulfberht / late are kept so saved configs still resolve.
    { id: 'hedeby', name: 'Broad', era: c('750–1000'), length: 'short', width: 'wide', cm: 76, widthCm: 5.6, fuller: 'single',
      note: 'Broad and near-parallel, with a wide fuller and a rounded point. Made for cutting.',
      story: 'The classic Viking blade (Geibig types 2 and 3): edges running almost parallel and a wide, shallow fuller down most of its length. Such blades were often pattern-welded, or carried an inlaid maker’s name.' },
    { id: 'ulfberht', name: 'Ulfberht', era: '9th–11th c.', length: 'medium', width: 'wide', cm: 78, widthCm: 5.5, fuller: 'single', shape: { bodyTaperMidWidth: 0.7, tipShoulderRound: 0.04 },
      note: 'The name +VLFBERH+T is inlaid down the fuller, and the blade narrows to a keener point.',
      story: 'About 170 blades carry the name +VLFBERH+T, inlaid near the hilt in letters of twisted steel rod, with a woven lattice on the reverse. Other smiths copied the name, sometimes garbled, as on a Finnish find that reads +VLEHRAHLDH+.' },
    { id: 'late', name: 'Late Viking', era: c('950–1100'), length: 'medium', width: 'standard', cm: 84, widthCm: 5.0, fuller: 'single', shape: { bodyTaperEnd: 0.86, bodyTaperMidWidth: 0.55, tipShoulderRound: 0 },
      note: 'Longer and more tapered, already close to the knightly swords that came after.',
      story: 'Geibig’s types 4 and 5, from the mid tenth to the late eleventh century: the strongest taper, narrower fullers and a longer run to the point. Type 5, the longest Viking blade, leads straight into the knightly type X.' },
  ],
  armingSword: [
    { id: 'x', name: 'Type X', era: c('975–1225'), length: 'medium', width: 'wide', cm: 80, widthCm: 5.0, fuller: 'single', shape: { bodyTaperEnd: 0.9, bodyTaperMidWidth: 0.75, tipShoulderRound: 0.05 },
      note: 'Broad, with a very wide, shallow fuller fading just before a rounded point.',
      story: 'Oakeshott’s first knightly type carries on the late Viking blade: about 80 cm long, broad, with only slight taper. The fuller is very wide and shallow and runs almost to the point.' },
    { id: 'xi', name: 'Type XI', era: c('1100–1175'), length: 'long', width: 'narrow', cm: 98, widthCm: 5.7, fuller: 'single', shape: { bodyTaperEnd: 0.88, bodyTaperMidWidth: 0.62, tipShoulderRound: 0 },
      note: 'Long and slender, tapering gradually to an acute point, with a narrow fuller.',
      story: 'A long, slender blade of the twelfth century, its narrow fuller running nearly the full length. One in the Klingenmuseum, Solingen, has a blade of about 99 cm under a 20 cm cross.' },
    { id: 'xii', name: 'Type XII', era: c('1150–1300'), length: 'medium', width: 'standard', cm: 88, widthCm: 5.6, fuller: 'single',
      note: 'Broad at the hilt with a marked taper to a good point; the fuller stops about two-thirds down.',
      story: 'The blade of the crusading age: broad at the hilt and tapering markedly to a point that can thrust, with the fuller shortened to about two-thirds of the length. Szczerbiec, the Polish coronation sword, has a type XII blade.' },
    { id: 'xiv', name: 'Type XIV', era: c('1270–1340'), length: 'short', width: 'wide', cm: 76, widthCm: 6.0, fuller: 'double', shape: { bodyTaperEnd: 0.72, bodyTaperMidWidth: 0.5, tipShoulderRound: 0 },
      note: 'Short, broad and sharply triangular; the fullers run about half the blade.',
      story: 'A short, broad blade of the later thirteenth and early fourteenth centuries, tapering hard to an acute point. Its fullers run about half the blade, as one broad groove or several narrow ones. The typology pairs it with a wheel pommel and a long, curved cross.' },
  ],
  longsword: [
    { id: 'xv', name: 'Type XV', era: c('1350–1500'), length: 'long', width: 'narrow', cm: 98, widthCm: 4.2, fuller: 'none', section: 'diamond', shape: { bodyTaperEnd: 0.8, bodyTaperMidWidth: 0.45 },
      note: 'Straight edges converging to an acute point, no fuller, a crisp ridge down the middle.',
      story: 'A stiff, strongly tapering blade of flattened-diamond section, made for the thrust. Later examples have hollowed faces on either side of the ridge, which catch the light as two long highlights.' },
    { id: 'xvii', name: 'Type XVII', era: c('1360–1420'), length: 'long', width: 'standard', cm: 100, widthCm: 5.0, fuller: 'none', section: 'hexagonal', shape: { bodyTaperEnd: 0.84, bodyTaperMidWidth: 0.55 },
      note: 'Long, heavy and evenly tapering, hexagonal in section: a stiff two-handed thruster.',
      story: 'A long, evenly tapering blade with a flat band down its centre between sharp shoulders. The Wallace Collection’s A461, of the later fourteenth century, shows this stiff hexagonal section on a shorter sword.' },
    { id: 'xviiia', name: 'Type XVIIIa', era: c('1400–1450'), length: 'long', width: 'standard', cm: 100, widthCm: 5.2, fuller: 'none', section: 'diamond', shape: { bodyTaperEnd: 0.9, bodyTaperMidWidth: 0.72 },
      note: 'Broad at the base; the taper starts gently and quickens toward the point, over a raised rib.',
      story: 'A fairly slender blade that holds its width and then curves in quickly to the point. The section is a diamond with a raised mid-rib, as on the broad, flattened-diamond blades of the fish-tail hilts of the mid fifteenth century.' },
    { id: 'xx', name: 'Type XX', era: '14th–15th c.', length: 'long', width: 'wide', cm: 95, widthCm: 5.8, fuller: 'double', section: 'lenticular', shape: { bodyTaperEnd: 0.9, bodyTaperMidWidth: 0.82, tipShoulderRound: 0.03 },
      note: 'Wide, with nearly parallel edges and two or three fullers below the cross.',
      story: 'A wide blade with little taper and two or three fullers, often a short central one flanked by two shorter ones. The point is rounded on type XX and acute on its variant XXa.' },
  ],
  bastardSword: [
    { id: 'xva', name: 'Type XVa', era: c('1350–1425'), length: 'long', width: 'narrow', cm: 96, widthCm: 4.2, fuller: 'none', section: 'diamond', shape: { bodyTaperEnd: 0.82, bodyTaperMidWidth: 0.42 },
      note: 'Long, slender and strongly tapering, with a crisp mid-ridge and no fuller.',
      story: 'The long, narrow, acutely tapering blade carried by most bastard swords on effigies of about 1360 to 1420. The Met’s hand-and-a-half sword 2006.564 has a blade of 97.8 cm on this pattern.' },
    { id: 'xviiib', name: 'Type XVIIIb', era: c('1450–1520'), length: 'long', width: 'narrow', cm: 92, widthCm: 4.0, fuller: 'none', section: 'diamond', shape: { bodyTaperEnd: 0.86, bodyTaperMidWidth: 0.6 },
      note: 'Slender and stiff, diamond in section, usually under a straight cross.',
      story: 'A slender diamond-section blade of the later fifteenth century. The typology pairs it with a distinctly waisted grip of 11 to 12 inches and, usually, a straight cross.' },
    { id: 'xviiic', name: 'Type XVIIIc', era: '15th c.', length: 'medium', width: 'wide', cm: 86, widthCm: 5.4, fuller: 'none', section: 'diamond', shape: { bodyTaperEnd: 0.88, bodyTaperMidWidth: 0.7 },
      note: 'Broad and fairly short, up to about 86 cm, often under a wheel pommel.',
      story: 'A broad blade up to 34 inches long, on a long grip with a pronounced swell in the middle. The typology often gives it an S-curved cross and usually a wheel pommel.' },
    { id: 'fullered', name: 'Broad fullered', era: c('1500–1580'), length: 'long', width: 'standard', cm: 91, widthCm: 5.0, fuller: 'single', section: 'lenticular', shape: { bodyTaperEnd: 0.83, bodyTaperMidWidth: 0.45 },
      note: 'Broad, with one central fuller that stops short of the point.',
      story: 'The German hand-and-a-half blade of the sixteenth century: broad, with a single central fuller that stops well short of the point. Smiths often struck their marks inside the fuller.' },
  ],
  greatsword: [
    { id: 'gothic', name: 'Gothic', era: c('1400–1460'), length: 'long', width: 'wide', cm: 117, widthCm: 6, fuller: 'none', section: 'diamond', shape: { bodyTaperEnd: 0.88, bodyTaperMidWidth: 0.6 },
      note: 'Broad, of flattened-diamond section, running straight from the cross with no ricasso.',
      story: 'The two-hander before the Landsknechts: a broad blade of flattened-diamond section with no ricasso and no hooks. Wallace A474 has a blade of 117 cm, and the whole sword weighs 2.9 kg.' },
    { id: 'zweihander', name: 'Zweihänder', era: c('1500–1600'), length: 'extraLong', width: 'standard', cm: 126, widthCm: 5.0, fuller: 'none', section: 'hexagonal',
      ricasso: { cm: 30, cover: 'leather', hooks: 'crescent' }, shape: { bodyTaperEnd: 0.84, bodyTaperMidWidth: 0.55 },  // Cleveland 1919.70: ricasso 34.7 cm; Wallace A468: leather over wood
      note: 'The full Landsknecht blade, 118–150 cm, with a long unsharpened ricasso below the cross.',
      story: 'The sixteenth-century two-hander blade, flattened-diamond or hexagonal in section, with a ricasso of 11 to 43 cm that could be held as a second grip. War swords of this size weigh about 2.5 to 3.8 kg.' },
    { id: 'montante', name: 'Montante', era: c('1540–1600'), length: 'extraLong', width: 'narrow', cm: 126.4, widthCm: 3.2, fuller: 'none', section: 'diamond',
      ricasso: { cm: 20.3, cover: 'bare', hooks: 'lugs' }, shape: { bodyTaperEnd: 0.9, bodyTaperMidWidth: 0.65 },  // Cleveland 1916.1509: ricasso 20.3 cm, small lugs
      note: 'Very long and straight, with a short ricasso: the Iberian two-hander.',
      story: 'The Toledo two-hander of the later sixteenth century: a very long, straight blade with a short ricasso of about 17 to 20 cm.' },
  ],
  falchion: [
    // Measured on the Conyers falchion (Hodges 1892, Archaeologia Aeliana 2/XV, and the Durham
    // photograph): 74 cm, ~3.8 cm at the hilt widening almost straight to 10.8 cm at 0.8 of the
    // length (10.85 before its corner is rounded), then one convex sweep to a point on the straight back; an incised
    // groove from the cross to nine tenths of the length, 1.8 cm from the back at the hilt running out to 2.5 cm
    // (about 1 in, Hodges) by mid-blade, as measured on the photograph.
    { id: 'cleaver', name: 'Cleaver', era: c('1250–1350'), length: 'medium', width: 'wide', cm: 74, widthCm: 3.8, fuller: 'single', clip: 0.8, fullerSpan: [0, 0.9],
      backPoint: { widestCm: 10.85, backCm: 3.1, grooveCm: 2.5, grooveHiltCm: 1.8 }, shape: { bodyTaperEnd: 0.78, bodyTaperMidWidth: 0.92, tipShoulderRound: 0.04 },  // 'single' = the groove near the back
      note: 'A straight back to the point and an edge that widens toward a broad, rounded end.',
      story: 'The Conyers type: a thin, light blade whose edge widens from about 4 cm at the hilt to 11 cm near the end, then curves round in one sweep to a point on the straight back. In place of a fuller it has a narrow groove about 25 mm from the back.' },
    { id: 'narrow', name: 'Narrow', era: c('1275–1350'), length: 'medium', width: 'narrow', cm: 80, widthCm: 4.8, fuller: 'single', swell: 0.33, clip: 0.85, shape: { bodyTaperEnd: 0.82, bodyTaperMidWidth: 0.85, tipShoulderRound: 0 },  // Thorpe: 48 → 56 mm; its fuller is on one face only, shown here as a groove
      note: 'Narrow, widening only slightly toward a clipped point.',
      story: 'The Thorpe type of the late thirteenth and early fourteenth centuries: 48 mm wide at the hilt and 56 mm at its widest, with a false edge bevelled like the true one.' },
    { id: 'short', name: 'Short broad', era: c('1250'), length: 'short', width: 'wide', cm: 64, widthCm: 5.5, fuller: 'none', swell: 1.6, clip: 0.76, shape: { bodyTaperEnd: 0.72, bodyTaperMidWidth: 0.95, tipShoulderRound: 0.05 },
      note: 'Short and broad, swelling to the tip, as painted in thirteenth-century manuscripts.',
      story: 'Known mostly from pictures: the Maciejowski Bible of about 1250 shows short, broad falchions swelling toward the tip. Surviving falchion blades run from 62 to 80 cm; this is the short end.' },
    { id: 'messer', name: 'Messer', era: c('1500'), length: 'long', width: 'standard', cm: 101, widthCm: 4.4, fuller: 'none', swell: 0.04, clip: 0.9, shape: { bodyTaperEnd: 0.9, bodyTaperMidWidth: 0.95, tipShoulderRound: 0 },
      note: 'Dead straight and parallel, the back cut off at a steep angle near the point.',
      story: 'The blade of a Grosses Messer of about 1500: straight, parallel and single-edged, with plain flat faces and the back cut off steeply near the point, a chisel-like clip.' },
  ],
  estoc: [
    { id: 'gothicStiff', name: 'Gothic stiff', era: c('1375–1400'), length: 'long', width: 'narrow', cm: 88, widthCm: 3.4, fuller: 'none', section: 'diamond', shape: { bodyTaperEnd: 0.8, bodyTaperMidWidth: 0.45 },
      note: 'Long and acutely tapering, with a strong central ridge and a very narrow point.',
      story: 'The early stiff thrusting blade of the late fourteenth century. One in Chicago, made in Germany about 1390–1400, has a ridged blade of 87.6 cm.' },
    { id: 'saddle', name: 'Saddle', era: c('1500–1540'), length: 'extraLong', width: 'narrow', cm: 125, widthCm: 2.8, fuller: 'none', section: 'triangular', shape: { bodyTaperEnd: 0.88, bodyTaperMidWidth: 0.5 },  // Cleveland 1916.686, AIC 1982.3325
      note: 'A long, edgeless spike up to 125 cm, triangular or diamond in section.',
      story: 'The estoc at its fullest: a rigid blade of up to 125 cm, often triangular with hollow-ground faces, so three hard lines of light run its length. It was made to thrust through mail and into the gaps of plate.' },
    { id: 'panzerstecher', name: 'Panzerstecher', era: c('1530–1550'), length: 'long', width: 'narrow', cm: 92, widthCm: 2.4, fuller: 'none', section: 'diamond', shape: { bodyTaperEnd: 0.9, bodyTaperMidWidth: 0.65 },
      note: 'A lighter needle from Hungary and the Ottoman lands, about 115 cm overall.',
      story: 'The Panzerstecher of Kasim Beg in Vienna, made about 1530, is 114.5 cm long and weighs only 0.85 kg.' },
  ],
};

export const FORMS: Record<ArchetypeKey, Form[]> = {
  vikingSword: [
    // Hersir's type H leads: the commonest Norwegian hilt, and the one only a Viking sword has.
    { id: 'hersirH', name: 'Hersir’s type H', era: c('800–950'), years: [800, 950],
      anchor: 'After Finnish Heritage Agency KM 18402:1',
      anchorUrl: 'https://museovirasto.finna.fi/Record/museovirasto.FE4D68B51D0D5FEE17E1354056773CBA',
      gripNote: GRIP_LOST,
      note: 'A wide, domed upper guard under a small three-sided cap, over an Ulfberht-type blade.',
      story: 'Petersen’s type H, the commonest hilt in Viking Norway: elliptical guards with gently domed faces and a small pyramidal cap riveted to the upper guard. This sword, found in Finland, has a blade of 78.2 cm signed +VLFBERHT+, a guard of 10.6 cm and an upper guard of 8.5 cm, and weighs 1340 g. Its guards are inlaid with silver and copper wire in a chequerboard, 24 wires to the centimetre, shown here as stripes.',
      blade: 'ulfberht', guard: 'vikingBar', pommel: 'pyramid', grip: 'leather', steel: 'satin', fittings: 'darkIron', wire: 'stripes', guardCm: 10.6 },
    { id: 'frankishFive', name: 'Frankish five-lobe', era: '9th–10th c.', years: [800, 1000],
      anchor: 'After Wallace Collection A456',
      anchorUrl: 'https://artsandculture.google.com/asset/sword-detail-unknown/SgEJJIhsBWl9YA',
      gripNote: GRIP_LOST,
      note: 'Five even lobes over a short square upper guard, on a short guard of almost square section.',
      story: 'Probably Frankish, of the ninth or tenth century: a two-layer pommel with a five-lobed top (Petersen’s type K), a short straight guard of almost square section with “HLI” incised on its face, and a broad blade with a shallow fuller running almost to the point. The blade is 76.5 cm and the whole sword 90.2 cm. Such hilts were overlaid with a silver-rich copper alloy, shown here by bronze.',
      blade: 'hedeby', guard: 'vikingBar', pommel: 'lobed5', grip: 'leather', steel: 'satin', fittings: 'bronze' },
    { id: 'jarlThree', name: 'Jarl’s three-lobe', era: 'late 9th–10th c.', years: [870, 1000],
      anchor: 'After Portable Antiquities Scheme KENT-328AD5',
      anchorUrl: 'https://finds.org.uk/database/artefacts/record/id/237370',
      gripNote: 'Only the pommel survives; the rest of the sword here, its grip included, is a reconstruction.',
      note: 'A great round central lobe between two smaller ones, sheathed in silver.',
      story: 'Petersen’s type S, the big three-lobed pommel with a dominant round centre, often covered with thick silver sheet over a cross-hatched iron surface and engraved. This form follows a silver-sheeted iron pommel found in Kent, decorated with acanthus leaves and measuring 78.8 × 39.9 × 36.5 mm. Its silver is shown here by bright steel fittings.',
      blade: 'hedeby', guard: 'vikingBar', pommel: 'lobed3', grip: 'leather', steel: 'satin', fittings: 'steel' },
    { id: 'gicelin', name: 'Gicelin', era: c('1050–1250'), years: [1050, 1250],
      anchor: 'After Finnish Heritage Agency KM 3631:1',
      anchorUrl: 'https://museovirasto.finna.fi/Record/museovirasto.453FB6C8D87044003B391646E7A082C4',
      gripNote: GRIP_LOST,
      note: 'A disc pommel and a blade signed GICELIN ME FECIT: the step to the knightly sword.',
      story: 'A disc replaces the nut-shaped pommel, and the guard ends are round and slightly drooped. The blade reads +INNOMINEDOMINI+ on one face and +GICELINMEFECIT+, Gicelin made me, on the other. Disc pommels in Finnish graves of about 1050 mark the bridge to the knightly sword.',
      blade: 'late', guard: 'longBar', pommel: 'disc', grip: 'leather', steel: 'satin', fittings: 'darkIron' },
  ],
  armingSword: [
    { id: 'whittlesea', name: 'Whittlesea Mere', era: c('1250–1300'), years: [1250, 1300],
      anchor: 'After V&A M.22-2002',
      anchorUrl: 'https://collections.vam.ac.uk/item/O67956/',
      gripNote: ['No grip survives on the original; the one here is a reconstruction, and its red leather is our choice.', GRIP_LOST],
      note: 'A long straight cross with gently flaring ends, and a wheel pommel with bevelled edges.',
      story: 'An English sword of 1250–1300, found in Whittlesea Mere. Its blade is built around two pattern-welded rods that form a shallow fuller, inlaid with talismanic letters in latten. The quillons end in slightly flaring round terminals, and the wheel pommel has bevelled edges.',
      blade: 'xii', guard: 'longBar', pommel: 'wheel', grip: 'leather', gripColor: '#351310', steel: 'polished', fittings: 'steel', guardCm: 18.5 },
    { id: 'norman', name: 'Norman', era: c('1050–1150'), years: [1050, 1150],
      anchor: 'After Finnish Heritage Agency KM 11840:1',
      anchorUrl: 'https://museovirasto.finna.fi/Record/museovirasto.BAA5F4D8856B07B87E99D27BFCB8B2F5',
      gripNote: GRIP_LOST,
      note: 'A broad blade with a rounded point, a short iron cross and a domed pommel.',
      story: 'The Finnish original dates to 1050–1150. Its straight cross measures just 13.9 cm from end to end. The iron pommel rises in a rounded arch over the grip, the shape Oakeshott called type B. Seen from above, it narrows to a point at either end.',
      blade: 'x', guard: 'longBar', pommel: 'brazilNut', grip: 'leather', steel: 'satin', fittings: 'darkIron', guardCm: 13.9 },
    { id: 'imperial', name: 'Imperial', era: c('1200'), years: [1198, 1218],
      anchor: 'After Kunsthistorisches Museum WS XIII 17',
      anchorUrl: 'https://www.khm.at/en/objectdb/detail/100441',
      note: 'A grip of twisted silver wire between a slender gilt cross and a pommel engraved on both faces.',
      story: 'The Reichsschwert, now in Vienna, was made between 1198 and 1218. A thin layer of gold covers the steel cross and domed pommel. One shield bears the imperial eagle. Turn the sword over to see the arms of Otto IV, three lions beside half an eagle.',
      blade: 'xii', guard: 'longBar', pommel: 'brazilNut', grip: 'wire', steel: 'polished', fittings: 'gilt' },
  ],
  longsword: [
    { id: 'italianGothic', name: 'Italian Gothic', era: '15th c.', years: [1400, 1500],
      anchor: 'After Wallace Collection A465',
      anchorUrl: wallace(60958),
      gripNote: ['No grip survives on the original; the one here is a reconstruction, and its green cord is our choice.', GRIP_LOST],
      note: 'A faceted fig pommel with shield-shaped recesses, over a flat cross broadened at the ends.',
      story: 'A fifteenth-century longsword, probably Italian. The flat, straight cross broadens at the ends, each pierced with a small cross, and the faceted fig pommel has recesses shaped like shields.',
      blade: 'xv', guard: 'flatBroad', pommel: 'scentStopper', grip: 'cord', gripColor: '#1a251d', steel: 'polished', fittings: 'steel' },
    { id: 'castillon', name: 'Castillon', era: c('1450–1520'), years: [1440, 1520],
      anchor: 'After Wallace Collection A475',
      anchorUrl: wallace(60968),
      gripNote: 'The cord grip on the original today is a modern replacement.',
      note: 'A long fish-tail pommel over a round cross ending in knobs, on a blackened hilt.',
      story: 'A blackened hilt with a straight cross, round in section, ending in knobs, and a small leaf-shaped projection over the blade. The pommel is a long fish-tail, and a fleur-de-lys mark sits 24 cm below the guard. The Wallace Collection compares it with a two-hander from Castillon in the Royal Armouries.',
      blade: 'xviiia', guard: 'roundCross', pommel: 'fishtail', grip: 'cord', steel: 'satin', gripColor: '#2b211c', fittings: 'darkIron', ecusson: true, guardCm: 20, gripCm: 20.2 },
    { id: 'milanese', name: 'Milanese court', era: c('1460'), years: [1450, 1470],
      anchor: 'After Wallace Collection A466',
      anchorUrl: wallace(60959),
      note: 'A gilt-bronze Italian fish-tail pommel and a black horn grip on a slim, acute blade.',
      story: 'The gilt-bronze pommel dates to about 1460. A fine ridge divides its two wings, with a notch cut into each outer edge. The black horn grip and the gilt copper cross with its half-round ends are later additions.',
      blade: 'xv', guard: 'roundCross', pommel: 'fishtail', grip: 'wood', gripColor: '#1f1b18', steel: 'polished', fittings: 'gilt', terminal: 'finial', guardCm: 17.5, gripCm: 10.3 },
  ],
  bastardSword: [
    // The writhen pommel is the bastard sword's instant tell (research), so this Form leads.
    { id: 'swiss', name: 'Swiss writhen', era: c('1500'), years: [1490, 1520],
      anchor: 'After Cleveland Museum of Art 1921.1253',
      anchorUrl: 'https://clevelandart.org/art/1921.1253',
      note: 'Six spiral ribs twist up the pommel. The flat arms of the cross end in turned finials.',
      story: 'On this hand-and-a-half sword of about 1500, the twist of the steel pommel echoes the diagonal cuts at the centre of the 26.4 cm cross. The original hilt is blackened; here it is bright. Dark leather covers the 21 cm wooden grip. A single narrow fuller fades a little over halfway along the 90.2 cm blade.',
      blade: 'fullered', guard: 'roundCross', pommel: 'writhen', grip: 'leather', steel: 'satin', fittings: 'steel', terminal: 'knob', gripCm: 21 },
    { id: 'blued', name: 'Blued hilt', era: c('1550'), years: [1540, 1560],
      anchor: 'After Cleveland Museum of Art 1916.1506',
      anchorUrl: 'https://clevelandart.org/art/1916.1506',
      note: 'Blue-black steel on a straight cross and a faceted pear pommel with a small button.',
      story: 'On this German sword of about 1550, the blue of the steel wears thin at the corners of the pommel. The cross spans 24.8 cm. The museum sword measures 123.9 cm overall and bears three unidentified marks in the long fuller of its 92.3 cm blade.',
      blade: 'fullered', guard: 'longBar', pommel: 'scentStopper', grip: 'leather', steel: 'satin', fittings: 'darkIron', gripCm: 23.04, guardCm: 24.8 },
    { id: 'raisedWheel', name: 'Raised wheel', era: '15th c.', years: [1400, 1500],
      anchor: 'After the Met 14.25.1196',
      anchorUrl: 'https://www.metmuseum.org/art/collection/search/35888',
      gripNote: ['The blue cord is our choice; in photographs the original seems to keep traces of a dark covering.',
        'In photographs the original’s grip seems to keep traces of a dark covering.'],
      note: 'A wheel pommel with a raised centre over a straight cross that widens at the tips.',
      story: 'The arms of this 25.4 cm cross narrow before flaring at the ends. Two slender tongues run along the grip and blade on each face. The Met’s fifteenth-century sword has a broad wheel and a partly exposed tang. Here the wheel has a low raised centre.',
      blade: 'xviiib', guard: 'flatBroad', pommel: 'wheel', grip: 'cord', steel: 'satin', fittings: 'steel', gripCm: 21.2, guardCm: 25.4 },
    { id: 'hookedCross', name: 'Hooked cross', era: 'early 15th c.', years: [1400, 1430],
      anchor: 'After the Met 1973.27.1',
      anchorUrl: 'https://www.metmuseum.org/art/collection/search/27311',
      note: 'A cross with tips turned toward the blade, a wheel pommel and a sharply ridged blade.',
      story: 'A ridge runs down the 103.8 cm blade of this early fifteenth-century sword, probably French. Each arm curves towards the point. Ivy runs along the cross and around a sprig on the pommel. The original measures 124.9 cm and has leaves picked out in green enamel. Here the medallion starts in bare metal.',
      blade: 'xva', guard: 'longBar', pommel: 'wheel', grip: 'leather', steel: 'polished', fittings: 'steel', terminal: 'hooked', gripCm: 13.52, guardCm: 22.9 },
  ],
  greatsword: [
    { id: 'montante', name: 'Montante', era: c('1550–1600'), years: [1550, 1600],
      anchor: 'After Cleveland Museum of Art 1916.1509',
      anchorUrl: 'https://clevelandart.org/art/1916.1509',
      note: 'A plain straight cross, small lugs, a fluted pommel and a very long blade.',
      story: 'A two-hander made in Toledo, 168.3 cm long. Two oval rings arc out from the straight cross, one on each face. Two small lugs project halfway along the 20.3 cm ricasso. The long leather grip narrows towards a fluted pommel.',
      blade: 'montante', guard: 'longQuillons', pommel: 'scentStopper', grip: 'leather', gripColor: '#1f1b18', steel: 'polished', fittings: 'steel', rings: 2, gripCm: 38, guardCm: 35.2 },
    { id: 'gothic', name: 'Gothic', era: c('1450'), years: [1440, 1460],
      anchor: 'After Wallace Collection A474',
      anchorUrl: wallace(60967),
      note: 'A polished steel pommel, a cord grip and a blackened cross with a small lobed leaf.',
      story: 'Possibly English, about 1450, and one of very few two-handed swords that date from before the sixteenth century. A ridge divides the cheeks of the pommel and runs down its long neck. The ends of the straight cross swell into spheres. The blade is 117 cm, and the sword weighs 2.9 kg.',
      blade: 'gothic', guard: 'roundCross', pommel: 'fishtail', grip: 'cord', gripColor: '#1f1b18', steel: 'satin', fittings: 'darkIron', ecusson: true, gripCm: 22.5, guardCm: 27.9 },
    { id: 'earlyTwoHander', name: 'Early two-hander', era: c('1400–1450'), years: [1400, 1450],
      anchor: 'After the Met 2023.580.1',
      anchorUrl: 'https://www.metmuseum.org/art/collection/search/35388',
      gripNote: ['Only the bare tang survives between the cross and the faceted pommel; the leather grip here is a reconstruction.',
        'Only the bare tang survives between the cross and the faceted pommel; the grip here is a reconstruction.'],
      note: 'A broad central facet and sloping shoulders distinguish the pommel. The cross ends in rounded bulbs.',
      story: 'A two-handed sword of about 1400–50, British or western European, 146.1 cm long with a 109.9 cm blade. A sharp ridge runs from the cross to the point.',
      blade: 'gothic', guard: 'roundCross', pommel: 'fishtail', grip: 'leather', gripColor: '#5a3c20', steel: 'polished', fittings: 'steel', gripCm: 25.7, guardCm: 29.2 },
  ],
  falchion: [
    { id: 'conyers', name: 'Conyers', era: c('1260'), years: [1250, 1272],
      anchor: 'After the Conyers falchion, Durham Cathedral',
      anchorUrl: 'https://www.durhamcathedral.co.uk/explore/treasures-collections/our-most-famous-items/the-conyers-falchion',
      note: 'A straight bronze cross with down-turned tips, a bronze disc pommel and a broad cleaver blade.',
      story: 'Made before 1272 and kept at Durham Cathedral, where it was presented to each new Bishop of Durham. The straight bronze cross is engraved with winged dragons, and its tips turn down toward the blade. The bronze disc pommel shows the arms of England in red enamel on one face and a black eagle on the other.',
      blade: 'cleaver', guard: 'longBar', pommel: 'disc', grip: 'wood', steel: 'satin', fittings: 'bronze', terminal: 'hooked', guardCm: 16.8,
      // Hodges 1892: ¾ in high at the centre widening to 1 in toward the ends, ¾ in thick round the blade thinning to
      // ¼ in; the turned-down ends taper to points (pl. XXI–XXII); the grip meets the cross with no collar.
      guardMm: { high: [19, 25], deep: [19, 6], point: 6, holdsGrip: true } },
    { id: 'thorpe', name: 'Thorpe', era: c('1320'), years: [1300, 1340],
      anchor: 'After the Thorpe falchion, Norwich Castle Museum',
      anchorUrl: 'https://nhe.esdm.co.uk/Monument/MNF9645',
      gripNote: GRIP_LOST,
      note: 'A narrow clipped blade, a straight pierced cross and engraved brass fittings.',
      story: 'The Thorpe falchion in Norwich Castle Museum is dated about 1320 by its straight cross, pierced with a cruciform hole. The blade is 80 cm long and narrow, with a fuller on one face only and a small brass crown inlaid. The brass pommel is engraved with animals and monsters.',
      blade: 'narrow', guard: 'longBar', pommel: 'disc', grip: 'leather', steel: 'satin', fittings: 'brass' },
    { id: 'grossesMesser', name: 'Grosses Messer', era: c('1500'), years: [1480, 1530],
      anchor: 'After Kunsthistorisches Museum A 173',
      anchorUrl: 'https://www.khm.at/en/object/372127/',
      note: 'A straight knife-hilted blade with a steep clip, a lug on the cross and a plain end cap.',
      story: 'The German Messer was the falchion’s knife-hilted cousin of the fifteenth and sixteenth centuries: a flat tang between riveted wooden grip plates, a lug (Nagel) on the cross to guard the knuckles, and a metal cap over the end. This Grosses Messer in Vienna, of about 1500 and 135 cm long, has a dead-straight blade cut off at a steep angle near the point, a small lug at the centre of the cross, a plain flat-topped cap, and a grip long enough for one and a half hands.',
      blade: 'messer', guard: 'roundCross', pommel: 'disc', grip: 'leather', steel: 'satin', fittings: 'darkIron', gripLength: 'long', hilt: 'messer', cap: 'cylinder', terminal: 'plain', gripCm: 27 },
  ],
  estoc: [
    // The saddle estoc leads: its triangular hollow-ground blade is the most documented estoc section.
    { id: 'saddle', name: 'Saddle estoc', era: 'early 16th c.', years: [1500, 1540],
      anchor: 'After Cleveland Museum of Art 1916.686',
      anchorUrl: 'https://clevelandart.org/art/1916.686',
      note: 'A very long rigid blade, a 30 cm grip, a cross curled at the tips and a small cap pommel.',
      story: 'A German estoc of the early 1500s with a blade of 125.3 cm, three-sided for strength, and a grip 30 cm long. The ends of the cross curl in opposite directions, one towards the rider and one away. Cleveland notes that such swords were sometimes carried from the saddle.',
      // Cleveland's 30 cm runs from the cross to the crown, including the 5.2 cm cap.
      blade: 'saddle', guard: 'longBar', pommel: 'scentStopper', grip: 'leather', steel: 'satin', fittings: 'darkIron', terminal: 'hooked', gripCm: 24.8, guardCm: 26.2 },
    { id: 'gothicStiff', name: 'Gothic stiff sword', era: 'late 14th c.', years: [1375, 1400],
      anchor: 'After Kunsthistorisches Museum A 2058',
      anchorUrl: 'https://www.khm.at/en/artworks/gotisches-stossschwert-zu-anderthalb-hand-539422',
      gripNote: ['The original now shows only its bare tang; the grip here is a reconstruction, and its tan leather is our choice.',
        'The original now shows only its bare tang; the grip here is a reconstruction.'],
      note: 'A plain straight cross, a flat-topped cone pommel and a ridged blade with a needle point.',
      story: 'A late fourteenth-century thrusting sword for one and a half hands, 111 cm long, now in Vienna. It has a plain straight cross of thin square bar and a truncated-cone pommel, and it survives in excavated condition.',
      blade: 'gothicStiff', guard: 'longBar', pommel: 'scentStopper', grip: 'leather', gripColor: '#80603c', steel: 'satin', fittings: 'darkIron', gripCm: 16.6, guardCm: 20.7 },
    { id: 'hungarian', name: 'Hungarian Panzerstecher', era: c('1550'), years: [1540, 1560],
      anchor: 'After Kunsthistorisches Museum C 104',
      anchorUrl: 'https://www.khm.at/en/artworks/panzerstecher-373635-1',
      note: 'Two dragons face one another beneath a short grip sheathed in gilt silver.',
      story: 'A Hungarian thrusting sword of about 1550, now in Vienna. The ends of the short cross curve towards the blade and open into dragons’ jaws. Bands of fire-gilt silver enclose fields of tiny silver grains on the grip and pear-shaped pommel. Its wooden scabbard is covered in what may be fish leather.',
      blade: 'panzerstecher', guard: 'arched', pommel: 'scentStopper', grip: 'wire', steel: 'polished', fittings: 'gilt', gripCm: 8.3, guardCm: 11.5 },
  ],
};

/*
 * Future Forms: anchored and verified in the research, but their defining feature needs a part that
 * does not exist yet. Each line: Form · anchor · parts it needs.
 *
 * Rule (author, 2026-11-01): at most 4 Forms per type, the best documented. Kept out for that reason:
 *   Viking Type X (PAS PUBLIC-4221F3, a pommel only) and Ringerike (PAS NMS-CFA5A1, a pommel only);
 *   falchion Maciejowski (Morgan MS M.638, a manuscript painting, not a surviving sword).
 *
 * Viking (Hersir's type H, Frankish five-lobe and Jarl's three-lobe are now Forms; they still lack
 * the chequer wire inlay, the inscribed guard face and the engraved silver sheet — Step 4)
 * - Wessex / Trewhiddle · Ashmolean AN1890.14, YORYM 1977.51 · curved upper and lower guards; lobed
 *   pommel with animal heads; silver and niello mounts; silver grip bands; pattern-welded steel.
 * - Crescent (type Z) · SHM 836967_HST · crescent upper guard that is the pommel; silver inlay.
 * - Ulfberht · GNM FG2187, Klingenmuseum 1973.W.005 · inscription layer with reverse lattice;
 *   three-part riveted pommel (FG2187).
 * - Ingelrii · Klingenmuseum 1959.W.128 · inscription layer; gilt accents (gold rope round the pommel,
 *   gold plaques on the guard ends) separate from the fittings tone.
 * - Animal-head (type R) · FHA KM 27141:1 · double animal-head pommel with bronze eyes; upper guard.
 *
 * Arming sword
 * - First Crusade · Klingenmuseum 1962.W.009 · orange-segment pommel; guard length 20 cm.
 * - Coronation · Szczerbiec (Wawel 137) · bow-tie cross; niello and gold plates.
 * - Effigy knight (type XIV, curved cross, wheel) · parts exist, but no museum object was verified.
 * - Rain guard · Klingenmuseum 1953.W.148 · leather rain guard; asymmetric cross; pommel unrecorded.
 * - Globular · V&A M.53-1921 · spherical pommel; inward-curving slender quillons.
 * - Cawood · Yorkshire Museum (V-wiki) · multi-lobed type M pommel.
 *
 * Longsword
 * - Imperial · KHM A 139 · etched motto band; embossed leather grip; gilt; pommel shape unrecorded.
 * - Pelican · KHM A 144 · gilt copper-wire grip; gold-inlaid mark; pommel shape unrecorded.
 * - Agincourt · Met 2006.564 · horizontally S-recurved cross; spherical pommel.
 *
 * Bastard sword
 * - Swiss / South German (now a Form, Cleveland 1921.1253) · still needs: two-stage or shouldered grip;
 *   serpentine guard loops (V&A M.603-1927).
 * - Saxon ring-hilt · Cleveland 1974.58 · finger rings and shell; cone pommel; shagreen grip.
 * - Munich cage · Wallace A480–A485 · knuckle guard and cage; onion or cone pommel; fish-skin grip;
 *   blued steel.
 * - Side rings · Wallace A477, V&A M.90-1930 · side rings or ring guard; roped collar; six-sided fig.
 *
 * Greatsword
 * - Landsknecht · Cleveland 1919.70, Wallace A468, A469 · crescent parrying hooks; side rings;
 *   S-scroll quillon terminals; leather-covered ricasso; two-stage grip with mouldings.
 * - Flamberge · Wallace A470, Cleveland 1919.71 · flame edge; brass-riveted leather grip; octagonal
 *   pommel; side rings with fleur-de-lys.
 * - Ducal Guard · Cleveland 1916.1508 · fish-shaped terminals; pierced crutch pommel; etched ricasso.
 * - Highland · Met 54.46.10 · forward-sloping quillons with quatrefoils; langets; turned wood grip.
 * - Milanese · Wallace A471 · baluster cross; side rings; etched-and-gilt ricasso.
 *
 * Falchion
 * - Landsknecht Messer · KHM A 123 · curved blade with clipped false edge; gilt fluted Nagel shell
 *   (the knife hilt and beak cap now exist; A 123 is a two-handed Kriegsmesser, kept out by design).
 * - Medici · Wallace A710 · gilt lion's-head pommel; etched and gilt blade.
 * - Venetian · Met 1984.73 · knuckle bow and S-quillons; spiked disc pommel.
 * - All falchions: single-edged wedge section with a back groove.
 *
 * Estoc
 * - Crutch pommel · AIC 1982.2120 · crutch (T-bar) pommel.
 * - Saxon courtier · Met 14.25.1049 · lozenge-ended flat quillons; side rings; shagreen grip with wire;
 *   fluted pear pommel.
 * - Kasim Beg · KHM C 162 · blued-and-gilt forte; dragon-head cross.
 * - Milan armour · KHM A 747 · ring hilt; blued steel with gold and silver damascening.
 * - All estocs: triangular hollow-ground and square sections.
 */
