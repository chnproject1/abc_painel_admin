// Gera as linhas pontilhadas a partir do contorno de terra do Natural Earth.
// Uso: node operacao/mapa.cjs <pasta node_modules com world-atlas e topojson-client>
const path = require('node:path')
const dir = process.argv[2] || path.join(__dirname,'../node_modules')
const atlas = require(path.join(dir,'world-atlas/land-50m.json'))
const land = require(path.join(dir,'topojson-client')).feature(atlas, atlas.objects.land)
const rings = land.features.flatMap(f => f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat())
const rows = []
for (let i=-88; i<88; ++i) {
  const lat = (i + .5) * 1.02
  const xs = []
  for (const ring of rings) {
    for (let j=1;j<ring.length;++j) {
      const [a,b] = ring[j-1], [x,y] = ring[j]
      if ((b>lat)!==(y>lat)) xs.push(a+(x-a)*(lat-b)/(y-b))
    }
  }
  xs.sort((a,b)=>a-b)
  const n = Math.round(360 * Math.cos(lat*Math.PI/180)/1.02)
  const points=[]
  for (let x=0,k=0;x<n;x++) {
    const lon = (x + (i%2 ? .5 : 0))*360/n-180
    while(k<xs.length && xs[k]<lon) k++
    if(k%2===1) points.push(x)
  }
  if(points.length) rows.push([lat.toFixed(2)*1,n,i%2?0.5:0,points])
}
require('node:fs').writeFileSync(path.join(__dirname,'../public/operacao/terra.js'),'// Made with Natural Earth · world-atlas (ISC)\nexport default '+JSON.stringify(rows)+';\n')
