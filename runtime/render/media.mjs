import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
export function validateMedia(job){const p=job?.payload;const video=job?.project==='MakeVideo';if(job?.operation!=='render-media'||(!video&&job?.project!=='MakeImage')||!exact(p,video?['format','orientation','colors','seconds']:['format','orientation','colors'])||p.format!==(video?'mp4':'png')||!['portrait','landscape'].includes(p.orientation)||!Array.isArray(p.colors)||p.colors.length!==2||p.colors.some(c=>typeof c!=='string'||!/^#[0-9a-f]{6}$/i.test(c))||(video&&(!Number.isInteger(p.seconds)||p.seconds<1||p.seconds>3)))throw Error('Invalid media request');return p;}
let active=false;
export async function renderMedia(job,{binary='ffmpeg'}={}){
 const p=validateMedia(job);if(active)throw Error('Media runtime busy');active=true;
 try{
  const video=p.format==='mp4';const [width,height]=p.orientation==='portrait'?[180,320]:[320,180];const frames=video?p.seconds*12:1;
  const colors=p.colors.map(c=>Buffer.from(c.slice(1),'hex'));const data=Buffer.alloc(width*height*3*frames);let i=0;
  for(let f=0;f<frames;f++)for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const t=(x/(width-1)+y/(height-1))/2;const phase=video?0.15*Math.sin(f/frames*Math.PI*2):0;const a=Math.min(1,Math.max(0,t+phase));for(let c=0;c<3;c++)data[i++]=Math.round(colors[0][c]*(1-a)+colors[1][c]*a);
  }
  const args=['-hide_banner','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',`${width}x${height}`,'-r','12','-i','pipe:0','-an','-threads','1',...(video?['-c:v','libx264','-pix_fmt','yuv420p','-movflags','frag_keyframe+empty_moov+default_base_moof','-f','mp4']:['-frames:v','1','-c:v','png','-f','image2pipe']),'pipe:1'];
  const bytes=await new Promise((resolve,reject)=>{const child=spawn(binary,args,{stdio:['pipe','pipe','ignore']});const chunks=[];let size=0;const timer=setTimeout(()=>{child.kill('SIGKILL');reject(Error('Media timeout'));},10000);child.on('error',e=>{clearTimeout(timer);reject(e)});child.stdin.on('error',()=>{});child.stdout.on('data',b=>{size+=b.length;if(size>512*1024){child.kill('SIGKILL');reject(Error('Media output limit'));}else chunks.push(b)});child.on('close',code=>{clearTimeout(timer);if(code!==0||size===0||size>512*1024)reject(Error('Media execution failed'));else resolve(Buffer.concat(chunks));});child.stdin.end(data);});
  return {mime:video?'video/mp4':'image/png',width,height,sha256:createHash('sha256').update(bytes).digest('hex'),base64:bytes.toString('base64')};
 }finally{active=false;}
}
