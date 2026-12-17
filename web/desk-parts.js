// The same digest algorithm runs on the server and in the browser.
async function deskDigest(bytes){
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
}
async function deskParts(value){
  if(!value||typeof value!=="object"||Array.isArray(value))return {};
  const large=[];
  for(const [key,field] of Object.entries(value)){
    if(!/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(key)||!field||typeof field!=="object")continue;
    const bytes=new TextEncoder().encode(JSON.stringify(field));
    if(bytes.length>=2048)large.push([key,bytes]);
  }
  return Object.fromEntries(await Promise.all(large.sort((a,b)=>b[1].length-a[1].length).slice(0,16)
    .map(async ([key,data])=>[key,await deskDigest(data)])));
}
