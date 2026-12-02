export function messagePage(messages,{before=null,query='',limit=100}={}){
 const needle=query.trim().toLowerCase(),rows=needle?messages.filter(m=>(m.text||m.name||'').toLowerCase().includes(needle)):messages;
 const index=before?rows.findIndex(m=>m.id===before):-1,end=index<0?rows.length:index,start=Math.max(0,end-limit),page=rows.slice(start,end);
 return {messages:page,total:rows.length,start,end,older:start>0?page[0].id:null,newer:end<rows.length?(rows[end+limit]?.id||null):null,hasNewer:end<rows.length};
}
