import {$,hoje,fmt,el,registro,avisoLista,etiqueta,tiposAfast,tiposAgenda,supabase} from "./modulos-gestao.js";
const metric=(label,id,href,desc)=>{const a=el("a","mg-metric");a.href=href;a.append(el("span","mg-muted",label));const s=el("strong","","—");s.id=id;a.append(s,el("span","mg-muted",desc));return a;};
function preencher(raiz,items,mensagem){raiz.replaceChildren(...items);if(!items.length)avisoLista(raiz,mensagem);}
export async function carregarDashboardPessoal(perfil){const raiz=$("resumoPessoal");if(!raiz||!perfil?.id)return;const uid=perfil.id,d=hoje();raiz.replaceChildren();const cards=el("div","mg-grid");cards.append(metric("Férias em análise","mgFerias","ferias.html","Pendentes e em análise"),metric("Documentos em análise","mgDocs","falta-abonada.html","Abonadas, justificativas e TRE"),metric("Próximas férias","mgProximas","ferias.html","Período aprovado"),metric("Notificações","mgNotificacoes","notificacoes.html","Não lidas"));raiz.append(cards);const colunas=el("div","mg-split");function sec(t){const s=el("section","mg-subsection"),l=el("div");s.append(el("h3","",t),l);l.append(el("p","mg-muted","Carregando..."));colunas.append(s);return l;}
const recentes=sec("Minhas últimas solicitações"),agenda=sec("Próximos compromissos"),afast=sec("Meus afastamentos atuais e futuros");raiz.append(colunas);const tarefas=[
supabase.from("ferias").select("id",{count:"exact",head:true}).eq("registrado_por",uid).in("status",["pendente","em_analise"]),
supabase.from("solicitacoes_documentos").select("id",{count:"exact",head:true}).eq("usuario_id",uid).in("status",["pendente","em_analise"]),
supabase.from("ferias").select("inicio1,fim1,retorno1").eq("registrado_por",uid).eq("status","aprovado").gte("fim1",d).order("inicio1").limit(1),
supabase.from("ferias").select("inicio2,fim2,retorno2").eq("registrado_por",uid).eq("status","aprovado").gte("fim2",d).order("inicio2").limit(1),
supabase.from("notificacoes_portal").select("id",{count:"exact",head:true}).eq("usuario_id",uid).is("lida_em",null),
supabase.from("ferias").select("id,inicio1,fim1,status,criado_em").eq("registrado_por",uid).order("criado_em",{ascending:false}).limit(5),
supabase.from("solicitacoes_documentos").select("id,tipo,data_referencia,status,criado_em").eq("usuario_id",uid).order("criado_em",{ascending:false}).limit(5),
supabase.from("agenda_institucional").select("titulo,tipo,inicio,fim").gte("fim",d).order("inicio").limit(5),
supabase.from("calendario_ferias").select("data,descricao").gte("data",d).order("data").limit(5),
supabase.from("afastamentos").select("tipo,inicio,fim,retorno").eq("usuario_id",uid).eq("cancelado",false).or("fim.is.null,fim.gte."+d).order("inicio").limit(5)];
const resp=await Promise.allSettled(tarefas);const r=resp.map(x=>x.status==="fulfilled"?x.value:{error:{message:"Consulta indisponível"}});const val=(i)=>r[i].error?null:r[i].data||[];for(const [i,id] of [[0,"mgFerias"],[1,"mgDocs"],[4,"mgNotificacoes"]])$(id).textContent=r[i].error?"—":String(r[i].count??0);
if(!r[2].error&&!r[3].error){const periodos=[...(val(2)||[]).map(x=>({inicio:x.inicio1,fim:x.fim1,retorno:x.retorno1})),...(val(3)||[]).map(x=>({inicio:x.inicio2,fim:x.fim2,retorno:x.retorno2}))].sort((x,y)=>x.inicio.localeCompare(y.inicio));$("mgProximas").textContent=periodos.length?(periodos[0].inicio<=d?"Em férias":fmt(periodos[0].inicio)):"Sem período";$("mgProximas").style.fontSize="20px";if(periodos.length){$("mgProximas").nextElementSibling.textContent="Retorno: "+fmt(periodos[0].retorno);}}
if(r[5].error||r[6].error)avisoLista(recentes,"Não foi possível consultar todas as solicitações.");else{const items=[...val(5).map(x=>({...x,titulo:"Férias",data:x.inicio1})),...val(6).map(x=>({...x,titulo:({abonada:"Falta abonada",justificativa:"Justificativa",tre:"Falta por TRE"}[x.tipo]||x.tipo),data:x.data_referencia}))].sort((a,b)=>b.criado_em.localeCompare(a.criado_em)).slice(0,5);preencher(recentes,items.map(x=>registro(x.titulo,"Referência: "+fmt(x.data),etiqueta(x.status))),"Nenhuma solicitação registrada.");}
if(r[7].error||r[8].error)avisoLista(agenda,"Não foi possível consultar a agenda.");else{const items=[...val(7),...val(8).map(x=>({titulo:x.descricao||"Dia sem expediente",tipo:"calendario",inicio:x.data,fim:x.data}))].sort((a,b)=>a.inicio.localeCompare(b.inicio)).slice(0,5);preencher(agenda,items.map(x=>registro(x.titulo,tiposAgenda[x.tipo]+" • "+fmt(x.inicio)+(x.fim!==x.inicio?" a "+fmt(x.fim):""))),"Nenhum compromisso cadastrado.");}
const link = el("a", "sg-btn mg-agenda-link", "Abrir agenda institucional");
link.href = "agenda.html";
const seta = el("span", "mg-agenda-seta", "→");
seta.setAttribute("aria-hidden", "true");
link.append(seta);
agenda.append(link);
if(r[9].error)avisoLista(afast,"Não foi possível consultar seus afastamentos.");else preencher(afast,val(9).map(x=>registro(tiposAfast[x.tipo],"Início: "+fmt(x.inicio)+" | Fim: "+fmt(x.fim)+" | Retorno: "+fmt(x.retorno))),"Nenhum afastamento atual ou futuro.");
}
