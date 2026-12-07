const $ = (id) => document.getElementById(id);
const views = ["home","chat","history","explore","settings","privacy"];
const STORAGE_KEY = "vexora_chats_v1";
let chats = loadChats();
let currentChat = null;
let busy = false;

function loadChats(){ try{return JSON.parse(localStorage.getItem(STORAGE_KEY)||"[]")}catch{return []} }
function saveChats(){ localStorage.setItem(STORAGE_KEY,JSON.stringify(chats.slice(0,40))); }
function toast(message){ const el=$("toast"); el.textContent=message; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2600); }
function showView(name){
  views.forEach(v=>$(v+"View")?.classList.toggle("hidden",v!==name));
  document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.view===name));
  $("app").classList.remove("hidden"); $("welcome").classList.add("hidden");
  $("chatView").classList.toggle("hidden",name!=="chat");
  if(name==="history") renderHistory();
  $("sidebar")?.classList.remove("open");
}
function newChat(){
  currentChat={id:Date.now(),title:"New conversation",messages:[]};
  chats.unshift(currentChat); saveChats(); renderMessages(); showView("chat");
}
function renderMessages(){
  const box=$("messages"); box.innerHTML="";
  if(!currentChat || !currentChat.messages.length){
    box.innerHTML='<div class="assistant-welcome"><div class="orbital-logo chat-orb"><span class="v-mark">V</span><i></i></div><h2>Hello. I’m VEXORA.</h2><p>I’m here to help you think, learn, search and create.</p></div>';return;
  }
  currentChat.messages.forEach(m=>{
    const div=document.createElement("div");div.className="message "+m.role+(m.error?" error":"");div.textContent=m.content;box.appendChild(div);
  });
  box.scrollTop=box.scrollHeight;
}
function addMessage(role,content,error=false){
  if(!currentChat)newChat();
  currentChat.messages.push({role,content,error});
  if(currentChat.title==="New conversation" && role==="user") currentChat.title=content.slice(0,48);
  saveChats();renderMessages();
}
async function sendMessage(text){
  const content=(text||"").trim();if(!content||busy)return;
  if(!currentChat){currentChat={id:Date.now(),title:"New conversation",messages:[]};chats.unshift(currentChat);}
  addMessage("user",content);
  busy=true;$("sendBtn").disabled=true;$("sendBtn").textContent="…";
  const pending=document.createElement("div");pending.className="message assistant";pending.textContent="VEXORA is thinking…";pending.id="pending";$("messages").appendChild(pending);
  try{
    const response=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:currentChat.messages.filter(m=>!m.error).map(m=>({role:m.role,content:m.content}))})});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"Unable to reach the AI service.");
    addMessage("assistant",data.reply);
  }catch(err){
    $("pending")?.remove();
    addMessage("assistant",err.message||"Something went wrong.",true);
  }finally{
    $("pending")?.remove();busy=false;$("sendBtn").disabled=false;$("sendBtn").textContent="↑";
  }
}
function renderHistory(){
  const list=$("historyList");list.innerHTML="";
  if(!chats.length){list.innerHTML='<p class="muted">No conversations yet.</p>';return;}
  chats.forEach(chat=>{
    const b=document.createElement("button");b.className="history-item";b.textContent=chat.title||"Conversation";
    b.onclick=()=>{currentChat=chat;renderMessages();showView("chat")};list.appendChild(b);
  });
}
$("getStarted").onclick=()=>{showView("home")};
$("signInSkip").onclick=()=>{showView("home")};
$("homeSearch").onsubmit=e=>{e.preventDefault();const t=$("homeInput").value;$("homeInput").value="";if(t){newChat();sendMessage(t)}};
$("chatForm").onsubmit=e=>{e.preventDefault();const t=$("chatInput").value;$("chatInput").value="";sendMessage(t)};
$("chatInput").addEventListener("input",e=>{e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,130)+"px"});
$("newChatSide").onclick=newChat;
document.querySelectorAll(".nav-btn").forEach(b=>b.onclick=()=>showView(b.dataset.view));
document.querySelectorAll(".feature-card[data-prompt]").forEach(b=>b.onclick=()=>{newChat();sendMessage(b.dataset.prompt)});
$("clearHistory").onclick=()=>{if(confirm("Clear all conversations saved on this device?")){chats=[];currentChat=null;saveChats();renderHistory();toast("Local history cleared.")}};
$("deleteData").onclick=()=>{if(confirm("Delete all VEXORA conversation data saved in this browser?")){localStorage.removeItem(STORAGE_KEY);chats=[];currentChat=null;renderHistory();toast("Local data deleted.")}};
$("menuBtn").onclick=()=>document.querySelector(".sidebar").classList.toggle("open");
showView("home");