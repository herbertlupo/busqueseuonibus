import {fetchCatalog} from './catalog-loader.js';
import {planTripsHybrid} from './planner.js';
self.onmessage=async({data:m})=>{try{const c=await fetchCatalog();const plans=planTripsHybrid(c,m.origin,m.dest,m.now,m.options);self.postMessage({id:m.id,plans});}catch{self.postMessage({id:m.id,error:true});}};
