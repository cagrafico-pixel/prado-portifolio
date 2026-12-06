import {readFileSync} from 'node:fs';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
const file=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const entries=[
 ['/','../public/index.html','text/html'],['/app.js','../public/app.js','text/javascript'],['/style.css','../public/style.css','text/css'],
 ['/admin/login.php','login.html','text/html'],['/admin','login.html','text/html'],['/admin/','login.html','text/html'],['/admin/editor','admin.html','text/html'],['/admin-access.js','access.js','text/javascript'],['/admin.css','admin.css','text/css'],['/admin.js','admin.js','text/javascript']
];
const assets=Object.fromEntries(entries.map(([route,path,type])=>[route,[type,file(path)]]));
const password=process.env.PRADO_ADMIN_PASSWORD;
if(!password||password.length<16||password.length>1024)throw Error('Configure PRADO_ADMIN_PASSWORD com no mínimo 16 caracteres.');
const salt=randomBytes(16).toString('hex');
const initialCredential={salt,hash:pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex')};
const definitions={pageAssets:assets,seed:JSON.parse(file('seed.json')),initialCredential,labels:JSON.parse(file('labels.json'))};
const prelude=Object.entries(definitions).map(([name,value])=>'const '+name+'='+JSON.stringify(value)+';').join('\n');
const source=[prelude,...['auth.js','video.js','worker.js'].map(file)].join('\n');
export default (await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))).default;
