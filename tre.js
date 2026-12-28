import { montarLayout } from './layout.js';
import { supabase } from './supabase.js';
import { aviso, erro, sucesso, carregando, fecharAlerta } from './alertas.js';
import { gerarPdfTre, exibirPdf, limparPdf } from './pdf.js?v=7';

const $ = id => document.getElementById(id);
let perfil, ocupado = false;

function contador() {
    $('contador').textContent = `${$('observacao').value.length}/500 caracteres`;
}

function removerAnexo() {
    $('anexo').value = '';
    $('infoAnexo').textContent = '';
    $('removerAnexo').hidden = true;
    limparPdf();
}

async function selecionarAnexo() {
    const arquivo = $('anexo').files[0];
    limparPdf();
    if (!arquivo) {
        removerAnexo();
        return;
    }
    if (!/\.(jpe?g|png|pdf)$/i.test(arquivo.name) || !arquivo.size || arquivo.size > 10 * 1024 * 1024) {
        removerAnexo();
        await aviso('Selecione JPG, JPEG, PNG ou PDF de até 10 MB.');
        return;
    }
    $('infoAnexo').textContent = arquivo.name;
    $('removerAnexo').hidden = false;
}

function limpar() {
    $('data').value = '';
    $('observacao').value = '';
    removerAnexo();
    contador();
}

function obterDados() {
    if (!$('formTre').reportValidity()) throw new Error('Selecione o dia da falta.');
    if (!perfil?.cargo?.trim()) throw new Error('Seu cargo não está cadastrado.');
    return {
        rf: perfil.rf,
        nome: perfil.nome,
        cargo: perfil.cargo,
        data: $('data').value,
        observacao: $('observacao').value.trim(),
        anexo: $('anexo').files[0] || null,
    };
}

async function gerar(evento) {
    evento.preventDefault();
    if (ocupado) return;
    let controles = [];
    try {
        const dados = obterDados();
        ocupado = true;
        limparPdf();
        controles = [...$('formTre').querySelectorAll('input,textarea,button')];
        controles.forEach(c => { c.disabled = true; });
        carregando('Gerando PDF...');

        const { data, error } = await supabase.rpc('acesso_autorizado');
        if (error || data !== true) throw new Error('Sessão inválida. Entre novamente.');

        const bytes = await gerarPdfTre(dados);
        exibirPdf(bytes, `Falta_TRE_${dados.data}_${dados.rf}.pdf`, $('formTre'), {
            tipo: 'tre',
            data: dados.data,
            usuarioId: perfil.id,
        });
        fecharAlerta();
        await sucesso('Baixe o PDF, assine e anexe a versão assinada para enviar.');
    } catch (e) {
        fecharAlerta();
        await erro(e.message || 'Não foi possível gerar o PDF.');
    } finally {
        ocupado = false;
        controles.forEach(c => { c.disabled = false; });
    }
}

async function iniciar() {
    try {
        if (!await montarLayout({ titulo: 'Falta por TRE', pagina: 'tre', somenteAdmin: false })) return;

        const { data: { user }, error: erroSessao } = await supabase.auth.getUser();
        if (erroSessao || !user) throw new Error('Sessão inválida.');
        const { data, error } = await supabase.from('perfis')
            .select('id,rf,nome,cargo,ativo').eq('id', user.id).single();
        if (error || !data?.ativo) throw new Error('Perfil não localizado.');
        perfil = data;

        $('rf').value = perfil.rf;
        $('nome').value = perfil.nome;
        $('cargo').value = perfil.cargo || '';
        contador();

        $('observacao').addEventListener('input', contador);
        $('anexo').onchange = selecionarAnexo;
        $('removerAnexo').onclick = removerAnexo;
        $('limpar').onclick = limpar;
        $('formTre').addEventListener('input', e => {
            if (!e.target.closest('#resultadoPdf')) limparPdf();
        });
        $('formTre').addEventListener('submit', gerar);
        $('gerarPdf').disabled = false;

        import('./documentos-solicitacoes.js?v=8')
            .then(m => m.iniciarMeusDocumentos('tre', user.id))
            .catch(() => {
                $('docHistorico').hidden = false;
                $('docStatus').textContent = 'Não foi possível carregar os documentos enviados.';
            });
    } catch (e) {
        $('app').hidden = true;
        $('carregando').hidden = false;
        $('carregando').textContent = e.message;
    }
}

iniciar();
