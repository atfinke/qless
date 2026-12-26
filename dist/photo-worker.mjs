import {makeTemplates,readPhoto} from './photo-reader.mjs';

self.onmessage=({data:{image,templates}})=>{
 const alphabet=templates??makeTemplates(new OffscreenCanvas(56,56));
 self.postMessage(readPhoto(image,alphabet));
};
