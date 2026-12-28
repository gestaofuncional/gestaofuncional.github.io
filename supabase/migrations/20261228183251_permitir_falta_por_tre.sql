alter table public.solicitacoes_documentos
    drop constraint solicitacoes_documentos_tipo_check,
    drop constraint solicitacoes_documentos_check,
    add constraint solicitacoes_documentos_tipo_check
        check (tipo in ('abonada', 'justificativa', 'tre')),
    add constraint solicitacoes_documentos_check
        check (
            (tipo = 'abonada' and abonada_id is not null)
            or (tipo in ('justificativa', 'tre') and abonada_id is null)
        );

-- Igual à versão anterior, com o tipo 'tre' aceito.
create or replace function public.enviar_documento_solicitacao(p_tipo text, p_data date, p_arquivo text)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare p public.perfis%rowtype; v_uid uuid:=auth.uid(); v_abonada uuid; v_id uuid;
begin
if v_uid is null or not coalesce(public.acesso_autorizado(),false) then raise exception 'Acesso não autorizado.' using errcode='42501'; end if;
if p_tipo is null or p_tipo not in ('abonada','justificativa','tre') or p_data is null or p_arquivo is null or p_arquivo !~ ('^'||v_uid::text||'/[0-9a-f-]{36}[.]pdf$') then raise exception 'Dados de envio inválidos.'; end if;
select id into v_id from public.solicitacoes_documentos where arquivo=p_arquivo and usuario_id=v_uid;
if found then return v_id;end if;
if not exists(select 1 from storage.objects where bucket_id='documentos-solicitacoes' and name=p_arquivo and owner_id=v_uid::text and metadata->>'mimetype'='application/pdf' and (metadata->>'size')::bigint between 1 and 10485760) then raise exception 'PDF não localizado ou inválido.';end if;
select * into p from public.perfis where id=v_uid and ativo;
if not found then raise exception 'Perfil não localizado.';end if;
if p_tipo='abonada' then
perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p.rf||':'||p_data::text,0));
select id into v_abonada from public.faltas_abonadas where registro=p.rf and data_abonada=p_data and registrado_por=v_uid limit 1;
if v_abonada is null then v_abonada:=public.registrar_falta_abonada(p_data);end if;
if exists(select 1 from public.solicitacoes_documentos where abonada_id=v_abonada and status<>'recusado') then raise exception 'Já existe um documento enviado para esta abonada.';end if;
end if;
insert into public.solicitacoes_documentos(usuario_id,tipo,rf,nome,secretaria,data_referencia,abonada_id,arquivo) values(v_uid,p_tipo,p.rf,p.nome,p.secretaria,p_data,v_abonada,p_arquivo) returning id into v_id;
return v_id;
end;$function$;

-- Igual à versão anterior, com o nome do tipo 'tre' na notificação do funcionário.
create or replace function public.decidir_documento_solicitacao(p_id uuid, p_status text, p_motivo text, p_revisao timestamp with time zone)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare r public.solicitacoes_documentos%rowtype; v_tipo text;
begin
if not coalesce(public.eh_administrador(),false) then raise exception 'Acesso não autorizado.' using errcode='42501';end if;
if p_status is null or p_status not in ('em_analise','aprovado','recusado') or length(coalesce(p_motivo,''))>500 or (p_status='recusado' and trim(coalesce(p_motivo,''))='') then raise exception 'Decisão inválida ou motivo ausente.';end if;
select * into r from public.solicitacoes_documentos where id=p_id for update;
if not found or r.atualizado_em is distinct from p_revisao or r.status not in ('pendente','em_analise') then raise exception 'Solicitação já decidida ou alterada. Atualize a lista.';end if;
update public.solicitacoes_documentos set status=p_status,motivo_decisao=nullif(trim(p_motivo),''),decidido_por=auth.uid(),decidido_em=now(),atualizado_em=clock_timestamp() where id=p_id;
v_tipo:=case r.tipo when 'abonada' then 'Falta abonada' when 'tre' then 'Falta por TRE' else 'Justificativa' end;
insert into public.notificacoes_portal(usuario_id,titulo,mensagem) values(r.usuario_id,v_tipo||': '||case p_status when 'aprovado' then 'aprovada' when 'recusado' then 'recusada' else 'em análise' end,'Documento referente a '||to_char(r.data_referencia,'DD/MM/YYYY')||case when coalesce(trim(p_motivo),'')<>'' then ' — '||trim(p_motivo) else '' end);
end;$function$;
