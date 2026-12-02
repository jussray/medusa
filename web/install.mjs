// Online-only installed application. No service worker or offline/private cache.
export const manifest={
 id:'/brand',name:'Medusa — Evidence Review',short_name:'Medusa',description:'Authenticated evidence review and decision assurance',start_url:'/brand',scope:'/',display:'standalone',background_color:'#100c19',theme_color:'#100c19',
 icons:[192,512].map(size=>({src:'/install/icon-'+size+'.svg',sizes:size+'x'+size,type:'image/svg+xml',purpose:'any'}))
};
function icon(size){return '<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#100c19"/><path d="M256 66 426 126V252C426 348 349 412 256 448 163 412 86 348 86 252V126Z" fill="none" stroke="#c9a76b" stroke-width="20"/><path d="M154 324V186L256 286 358 186V324" fill="none" stroke="#e9d2a1" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
export function installAsset(path){
 if(path==='/manifest.webmanifest')return ['application/manifest+json; charset=utf-8',JSON.stringify(manifest)];
 if(path==='/install/icon-192.svg')return ['image/svg+xml; charset=utf-8',icon(192)];
 if(path==='/install/icon-512.svg')return ['image/svg+xml; charset=utf-8',icon(512)];
 return null;
}
export function installPage(html){return html.replace('</head>','<link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#100c19"></head>')}
