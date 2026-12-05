// Plus Code (Open Location Code) of a WO point: gxdispatch.js and gxmap.js. From the repository root:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/pluscode.test.mjs
let n = 0, bad = 0;
const eq = (t, a, b) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; print('FAIL ' + t + '\n  got  ' + JSON.stringify(a) + '\n  want ' + JSON.stringify(b)); } };
const { plusCode } = await import('../gxdispatch.js');
// Reference codes from the Open Location Code test data and Google Maps.
eq('test data 1', plusCode(47.0000625, 8.0000625).full, '8FVC2222+22');
eq('test data 2', plusCode(-41.2730625, 174.7859375).full, '4VCPPQGP+Q9');
eq('Zurich', plusCode(47.365590, 8.524997).full, '8FVC9G8F+6X');
eq('Bali starts with 6P3Q', plusCode(-8.6765, 115.1648).full.slice(0, 4), '6P3Q');
eq('short form drops the first 4 digits', plusCode(-8.6765, 115.1648).short, plusCode(-8.6765, 115.1648).full.slice(4));
eq('no point', [plusCode(null, 115), plusCode(-8.6, undefined), plusCode('', 115), plusCode(0, 0), plusCode('x', 1)], [null, null, null, null, null]);
eq('edges', [plusCode(90, 180).full.length, plusCode(-90, -180).full], [11, '22222222+22']);
// gxmap.js has the same function: compare its source.
const M = new Function(readFile('gxmap.js').match(/const OLC[\s\S]*?\n}\n/)[0].replace('export ', '') + 'return plusCode;')();
const pts = [[-8.6765, 115.1648], [-7.9666, 112.6326], [-1.2379, 116.8529], [-0.5022, 117.1536], [-6.2088, 106.8456], [47.0000625, 8.0000625]];
eq('gxmap.js gives the same codes', pts.map(p => M(p[0], p[1]).full), pts.map(p => plusCode(p[0], p[1]).full));
print((n - bad) + ' of ' + n + ' checks passed');
