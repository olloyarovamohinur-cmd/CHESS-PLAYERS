const express=require('express'),http=require('http'),{Server}=require('socket.io'),{Chess}=require('chess.js'),crypto=require('crypto');
const app=express(),server=http.createServer(app),io=new Server(server);
app.use(express.static('public'));
const rooms=new Map();
function state(r){return {fen:r.game.fen(),turn:r.game.turn(),check:r.game.isCheck(),over:r.game.isGameOver(),status:r.game.isCheckmate()?'Mat! '+(r.game.turn()==='w'?'Qora':'Oq')+' yutdi':r.game.isDraw()?'Durang':'',players:r.players.length};}
function send(code){const r=rooms.get(code);if(r)io.to(code).emit('state',state(r));}
io.on('connection',s=>{
let code=null;
function leave(){if(!code)return;const c=code,r=rooms.get(c);code=null;s.leave(c);if(r){r.players=r.players.filter(p=>p!==s.id);if(!r.players.length)rooms.delete(c);else{io.to(c).emit('notice','Raqib chiqib ketdi');send(c);}}}
s.on('create',()=>{leave();let c;do{c=crypto.randomBytes(4).toString('hex').toUpperCase()}while(rooms.has(c));rooms.set(c,{game:new Chess(),players:[s.id]});code=c;s.join(c);s.emit('joined',{code:c,color:'w'});send(c);});
s.on('join',raw=>{const c=String(raw).trim().toUpperCase(),r=rooms.get(c);if(!r||r.players.length>=2){s.emit('errorMessage','Xona topilmadi yoki band');return;}leave();code=c;r.players.push(s.id);s.join(c);s.emit('joined',{code:c,color:'b'});send(c);});
s.on('move',m=>{const r=rooms.get(code);if(!r||r.players.length!==2||r.game.isGameOver())return;const i=r.players.indexOf(s.id);if(i<0||(i===0?'w':'b')!==r.game.turn())return;try{r.game.move({from:m.from,to:m.to,promotion:'q'});send(code);}catch(e){s.emit('errorMessage','Noto‘g‘ri yurish');}});
s.on('disconnect',leave);
});
server.listen(process.env.PORT||3000);