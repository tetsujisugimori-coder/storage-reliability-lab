// Synthetic Node-only persistence. Two separate logical files, not independent physical media.
import {open,rename,mkdir,readFile} from "node:fs/promises";
import {dirname} from "node:path";
import {randomUUID} from "node:crypto";
async function atomicJSON(path,value){
  await mkdir(dirname(path),{recursive:true});
  const temp=path+".tmp-"+randomUUID();
  const fd=await open(temp,"wx",0o600);
  try {await fd.writeFile(JSON.stringify(value));await fd.sync();}finally{await fd.close();}
  await rename(temp,path);
  const dir=await open(dirname(path),"r");
  try{await dir.sync();}finally{await dir.close();}
}
export async function persistMedia(path,ledger){await atomicJSON(path,ledger.exportMedia());}
export async function persistWitness(path,ledger){await atomicJSON(path,ledger.exportWitness());}
export async function loadMedia(path,ledger){ledger.loadMedia(JSON.parse(await readFile(path,"utf8")));}
export async function loadWitness(path,ledger){ledger.loadWitness(JSON.parse(await readFile(path,"utf8")));}
