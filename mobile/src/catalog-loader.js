export async function decodeCatalog(response){
 if(!response.ok||!response.body)throw Error('Catálogo indisponível');
 if(typeof DecompressionStream!=='function')throw Error('WebView desatualizado: gzip indisponível');
 const decoded=response.body.pipeThrough(new DecompressionStream('gzip'));
 const data=await new Response(decoded).json();
 if(!data?.lines||!data?.stops||!data?.byStop||!data?.trips)throw Error('Catálogo inválido');
 return data;
}
export async function fetchCatalog(fetcher=fetch){
 const response=await fetcher('./catalog.bin',{cache:'no-store'});
 return decodeCatalog(response);
}
