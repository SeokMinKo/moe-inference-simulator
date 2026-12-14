const fs=require('node:fs');const path=require('node:path');const root=path.join(__dirname,'..');
let html=fs.readFileSync(path.join(root,'batch.html'),'utf8');
html=html.replace('<link rel="stylesheet" href="styles.css">',()=>'<style>'+fs.readFileSync(path.join(root,'styles.css'),'utf8')+'</style>');
for(const name of ['hardware.js','config.js','model.js','sweep.js','app.js'])html=html.replace(`<script src="${name}"></script>`,()=>'<script>'+fs.readFileSync(path.join(root,name),'utf8')+'</script>');
fs.writeFileSync(path.join(root,'moe-inference-simulator.html'),html);

// Inline the shared catalog so Roofline still works as a single offline HTML file.
const roofPath=path.join(root,'roofline-lab/index.html');
const roof=fs.readFileSync(roofPath,'utf8');
const catalog=fs.readFileSync(path.join(root,'hardware.js'),'utf8').trim();
const block=/\/\/ BEGIN GENERATED HARDWARE[\s\S]*?\/\/ END GENERATED HARDWARE/;
if(!block.test(roof))throw Error('Missing Roofline hardware markers');
fs.writeFileSync(roofPath,roof.replace(block,()=>'// BEGIN GENERATED HARDWARE\n'+catalog+'\n// END GENERATED HARDWARE'));
