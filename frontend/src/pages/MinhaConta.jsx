// MinhaConta.jsx — a área logada: quem sou, minha ficha, quem me viu, meus vídeos
import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { api } from '../api/client'
import Toast from '../components/Toast'
import './MinhaConta.css'

export default function MinhaConta() {
  const { token, sair } = useAuth()
  const navegar = useNavigate()     // programa a "saida" da pagina apos excluir
  const [eu, setEu] = useState(null)        // /auth/me
  const [views, setViews] = useState(null)  // visualizações (só atleta)
  const [meusVideos, setMeusVideos] = useState([])
  const [ficha, setFicha] = useState({
    data_nascimento: '', posicao: '', categoria: '',
    cidade: '', estado: '', clube_atual: '', bio: '',
  })
  const [erro, setErro] = useState(null)
  const [ok, setOk] = useState(null)        // mensagens de sucesso
  const [salvando, setSalvando] = useState(false)  // loading do "Salvar ficha"
  const [enviando, setEnviando] = useState(false)  // loading do "Enviar vídeo"
  const [arquivo, setArquivo] = useState(null)
  const [tituloVideo, setTituloVideo] = useState('')
  const [fichaOlheiro, setFichaOlheiro] = useState({ organizacao: '', cargo: '' })
  const [vinculos, setVinculos] = useState(null)              // null = carregando · [] = nenhum
  const [novoVinculo, setNovoVinculo] = useState({ atleta_id: '', parentesco: '' })
  const [confirmandoExclusao, setConfirmandoExclusao] = useState(false)  // form aberto?
  const [senhaConta, setSenhaConta] = useState('')     // senha digitada na confirmação
  const [excluindo, setExcluindo] = useState(false)    // loading do "Excluir"

  // 1) quem sou eu
  useEffect(() => {
    if (!token) return                       // sem token não busca nada
    api('/auth/me')
      .then(setEu)
      .catch(e => setErro(e.detail))
  }, [token])

  // 2) se tenho ficha de atleta: busco visualizações, vídeos e a ficha atual
  useEffect(() => {
    if (!eu?.atleta_id) return               // ?. = "se existir" (olheiro não tem)
    Promise.all([
      api(`/perfil/${eu.atleta_id}/visualizacoes`),
      api(`/perfil/${eu.atleta_id}/videos`),
      api(`/perfil/${eu.atleta_id}`),
    ])
      .then(([v, vids, f]) => {
        setViews(v)
        setMeusVideos(vids)
        // pré-preenche o form com o que já existe no banco
        setFicha({
          data_nascimento: f.data_nascimento,
          posicao: f.posicao,
          categoria: f.categoria,
          cidade: f.cidade,
          estado: f.estado,
          clube_atual: f.clube_atual ?? '',
          bio: f.bio ?? '',
        })
      })
      .catch(e => setErro(e.detail))
  }, [eu?.atleta_id])

  // 3) olheiro: busca a ficha pra pré-preencher o form.
  // Se ainda não tem ficha, o backend responde 403 — tratamos como
  // "form vazio" (é o estado normal de olheiro recém-cadastrado)
  useEffect(() => {
    if (eu?.tipo_usuario !== 'olheiro') return   // só quem é olheiro busca
    api('/olheiro')
      .then(f => setFichaOlheiro({ organizacao: f.organizacao ?? '', cargo: f.cargo ?? '' }))
      .catch(() => {})                            // sem ficha ainda = form vazio, sem erro na tela
  }, [eu?.tipo_usuario])

  // 4) responsável: busca meus vínculos ativos
  // (o "caderno" de menores que eu represento — null = ainda carregando)
  useEffect(() => {
    if (eu?.tipo_usuario !== 'responsavel') return   // só quem é responsável busca
    api('/responsaveis/meus-vinculos')
      .then(setVinculos)
      .catch(e => setErro(e.detail))
  }, [eu?.tipo_usuario])

  // DEPOIS de todos os hooks (regra do React: hook nunca pode ficar
  // atrás de return condicional), a guarda da rota:
  if (!token) return <Navigate to="/login" replace />

  // Só um erro de CARREGAMENTO inicial derruba a página (sem `eu` não dá
  // pra renderizar nada). Erros de AÇÃO (salvar/enviar) são mostrados
  // embaixo do título — assim o formulário NÃO some da tela do usuário.
  if (!eu && erro) return <div className="pagina"><p className="erro">Erro: {erro}</p></div>
  if (!eu) return <div className="pagina"><p>Carregando…</p></div>

  // PUT /perfil/completar: cria OU atualiza (o backend decide)
  async function salvarFicha(e) {
    e.preventDefault()
    setErro(null); setOk(null); setSalvando(true)   // botão vira "Salvando…"
    try {
      await api('/perfil/completar', { method: 'PUT', corpo: ficha })
      setOk('Ficha salva! 🎉')
      // Primeira vez criando a ficha: /auth/me ainda não tinha atleta_id.
      // Recarrega pra "quem me viu" e vídeos aparecerem sem relogar.
      if (!eu.atleta_id) setEu(await api('/auth/me'))
    } catch (e) {
      setErro(e.detail)                              // fica inline, sem sumir com a página
    } finally {
      setSalvando(false)                             // roda sempre (sucesso ou erro)
    }
  }

  // POST /videos/upload — multipart (arquivo + título)
  async function enviarVideo(e) {
    e.preventDefault()
    setErro(null); setOk(null)
    if (!arquivo) { setErro('Escolha um arquivo de vídeo'); return }
    setEnviando(true)                                // botão vira "Enviando…"
    try {
      const form = new FormData()             // "envelope" multipart
      form.append('arquivo', arquivo)          // chave = mesmo nome do backend
      form.append('titulo', tituloVideo)
      await api('/videos/upload', { method: 'POST', corpo: form })
      setOk('Vídeo enviado! 🎉')
      setArquivo(null); setTituloVideo('')
      // recarrega a lista
      setMeusVideos(await api(`/perfil/${eu.atleta_id}/videos`))
    } catch (e) { setErro(e.detail) }
    finally { setEnviando(false) }
  }

  // PUT /olheiro/completar: cria OU atualiza a ficha do olheiro (upsert)
  async function salvarPerfilOlheiro(e) {
    e.preventDefault()
    setErro(null); setOk(null); setSalvando(true)   // botão vira "Salvando…"
    try {
      await api('/olheiro/completar', { method: 'PUT', corpo: fichaOlheiro })
      setOk('Perfil salvo! 🎉')
    } catch (e) {
      setErro(e.detail)                              // inline, sem derrubar a página
    } finally {
      setSalvando(false)
    }
  }

  // POST /responsaveis — cria vínculo com um menor
  // Erros possíveis: 404 (id não existe) · 409 (já vinculado) · 400 (não é menor)
  async function vincular(e) {
    e.preventDefault()
    setErro(null); setOk(null); setSalvando(true)
    try {
      const criado = await api('/responsaveis', {
        method: 'POST',
        corpo: {
          atleta_id: Number(novoVinculo.atleta_id),   // input devolve string → vira número
          parentesco: novoVinculo.parentesco,
        },
      })
      setVinculos([...(vinculos ?? []), criado])            // espelho: aparece sem refazer busca
      setNovoVinculo({ atleta_id: '', parentesco: '' })     // limpa o formulário
      setOk('Vínculo criado! 🎉')
    } catch (e) {
      setErro(e.detail)
    } finally {
      setSalvando(false)
    }
  }

  // DELETE /responsaveis/{id} — desativa (soft delete: a linha fica p/ auditoria)
  async function desvincular(vinculo) {
    setErro(null); setOk(null)
    try {
      await api(`/responsaveis/${vinculo.id}`, { method: 'DELETE' })
      setVinculos(vinculos.filter(v => v.id !== vinculo.id))   // espelho: tira da lista
      setOk('Vínculo removido')
    } catch (e) {
      setErro(e.detail)
    }
  }

  // DELETE /conta — LGPD: apagar a conta é IRREVERSÍVEL. Mesmo logado,
  // exigimos a senha de novo (se roubarem o token, sem a senha não apagam).
  // Só saímos da sessão DEPOIS do backend confirmar (204).
  async function excluirConta(e) {
    e.preventDefault()
    setErro(null); setExcluindo(true)
    try {
      await api('/conta', { method: 'DELETE', corpo: { senha: senhaConta } })
      // conta apagada no servidor → derruba a sessão local e volta pra vitrine
      sair()
      navegar('/')
    } catch (e) {
      setErro(e.detail)          // ex.: "Senha incorreta" — fica na tela, form continua aberto
    } finally {
      setExcluindo(false)
    }
  }

  function campo(nome, tipo = 'text') {
    return (
      <input
        type={tipo}
        value={ficha[nome]}
        onChange={e => setFicha({ ...ficha, [nome]: e.target.value })}
      />
    )
  }

  return (
    <div className="pagina">
      <h1>Minha conta</h1>
      {/* Sucesso = toast passageiro (some em 3s); erro = fica embaixo */}
      <Toast mensagem={ok} aoSumir={() => setOk(null)} />
      {erro && <p className="erro">{erro}</p>}

      {/* ---- Dados da conta ---- */}
      <section className="cartao-secao">
        <h2>Dados da conta</h2>
        <p>
          {eu.nome ?? '(sem nome)'} · {eu.email}<br />
          Tipo: <b>{eu.tipo_usuario}</b> · Plano: {eu.plano}
        </p>
        {eu.atleta_id && (
          <Link to={`/perfil/${eu.atleta_id}`}>Ver meu perfil público →</Link>
        )}
      </section>

      {/* ---- Form da ficha: só quem tem atleta_id vê ---- */}
      {eu.tipo_usuario === 'atleta' && (
        <>
          <section className="cartao-secao">
            <h2>{eu.atleta_id ? 'Editar ficha do atleta' : 'Criar ficha de atleta'}</h2>
            <form onSubmit={salvarFicha} className="grade-campos">
              <label>Data de nascimento {campo('data_nascimento', 'date')}</label>
              <label>Posição {campo('posicao')}</label>
              <label>Categoria {campo('categoria')}</label>
              <label>Cidade {campo('cidade')}</label>
              <label>Estado (UF) {campo('estado')}</label>
              <label>Clube atual {campo('clube_atual')}</label>
              <label className="largura-toda">Bio {campo('bio')}</label>
              <button type="submit" className="largura-toda" disabled={salvando}>
                {salvando ? 'Salvando…' : 'Salvar alterações'}
              </button>
            </form>
          </section>

          {/* ---- Quem me viu ---- */}
          {views && (
            <section className="cartao-secao">
              <h2>👀 Quem viu meu perfil</h2>
              <p>
                <b>{views.total_visitas}</b> visitas ·{' '}
                <b>{views.visitantes_unicos}</b> pessoas únicas ·{' '}
                <b>{views.visitas_anonimas}</b> anônimas
              </p>
              <ul className="lista-recentes">
                {views.visitantes_recentes.map((v, i) => (
                  <li key={i}>
                    {v.nome ?? 'Visitante anônimo'}{' '}
                    <span>{new Date(v.visto_em).toLocaleString('pt-BR')}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* ---- Upload de vídeo ---- */}
          <section className="cartao-secao">
            <h2>🎬 Enviar vídeo (.mp4, .mov ou .webm)</h2>
            <form onSubmit={enviarVideo} className="grade-campos">
              <label>Título
                <input value={tituloVideo} onChange={e => setTituloVideo(e.target.value)} required />
              </label>
              <label>Arquivo
                <input type="file" accept=".mp4,.mov,.webm" onChange={e => setArquivo(e.target.files[0])} required />
              </label>
              <button type="submit" className="largura-toda" disabled={enviando}>
                {enviando ? 'Enviando…' : 'Enviar vídeo'}
              </button>
            </form>
            <h3>Meus vídeos ({meusVideos.length})</h3>
            <ul className="lista-videos">
              {meusVideos.map(v => (
                <li key={v.id}>{v.titulo} <span>{v.tipo_origem}</span></li>
              ))}
            </ul>
          </section>
        </>
      )}

      {/* ---- Área do olheiro: completar ficha (obrigatória pra favoritar) ---- */}
      {eu.tipo_usuario === 'olheiro' && (
        <section className="cartao-secao">
          <h2>Seu perfil de olheiro</h2>
          <p>Preencha para poder favoritar atletas na vitrine.</p>
          <form onSubmit={salvarPerfilOlheiro} className="grade-campos">
            <label>Organização
              <input
                value={fichaOlheiro.organizacao}
                onChange={e => setFichaOlheiro({ ...fichaOlheiro, organizacao: e.target.value })}
              />
            </label>
            <label>Cargo
              <input
                value={fichaOlheiro.cargo}
                onChange={e => setFichaOlheiro({ ...fichaOlheiro, cargo: e.target.value })}
              />
            </label>
            <button type="submit" className="largura-toda" disabled={salvando}>
              {salvando ? 'Salvando…' : 'Salvar alterações'}
            </button>
          </form>
        </section>
      )}

      {/* ---- Área do responsável: vínculos com menores (LGPD) ---- */}
      {eu.tipo_usuario === 'responsavel' && (
        <section className="cartao-secao">
          <h2>👨‍👩‍👧 Meus vínculos</h2>
          <p>Menores que você representa. É esse vínculo que libera mensagens de olheiros (LGPD).</p>

          {/* null = ainda carregando · [] = nenhum vínculo ainda */}
          {vinculos === null && <p>Carregando…</p>}
          {vinculos?.length === 0 && <p>Nenhum vínculo ainda — use o formulário abaixo.</p>}

          {vinculos?.map(v => (
            <div key={v.id} className="linha-vinculo">
              <span>
                👤 Atleta <Link to={`/perfil/${v.atleta_id}`}>#{v.atleta_id}</Link>
                {' · '}{v.parentesco}
              </span>
              <button type="button" onClick={() => desvincular(v)}>Desvincular</button>
            </div>
          ))}

          <h3>Vincular a um atleta</h3>
          <p>Dica: abra o perfil do atleta — o id está no endereço (/perfil/1).</p>
          <form onSubmit={vincular} className="grade-campos">
            <label>ID do atleta
              <input
                type="number" min="1" required
                value={novoVinculo.atleta_id}
                onChange={e => setNovoVinculo({ ...novoVinculo, atleta_id: e.target.value })}
              />
            </label>
            <label>Parentesco
              <input
                required
                placeholder="mãe, pai, tutor…"
                value={novoVinculo.parentesco}
                onChange={e => setNovoVinculo({ ...novoVinculo, parentesco: e.target.value })}
              />
            </label>
            <button type="submit" className="largura-toda" disabled={salvando}>
              {salvando ? 'Vinculando…' : 'Criar vínculo'}
            </button>
          </form>
        </section>
      )}

      {/* ---- Zona de perigo: excluir conta (LGPD) — sempre no fim da página ---- */}
      <section className="cartao-secao zona-perigo">
        <h2>⚠️ Excluir minha conta</h2>
        <p>
          Apaga <b>definitivamente</b> seus dados: perfil, mensagens, avaliações,
          favoritos e vídeos. <b>Não dá para desfazer.</b>
        </p>

        {!confirmandoExclusao ? (
          <button type="button" className="botao-perigo" onClick={() => setConfirmandoExclusao(true)}>
            Excluir minha conta…
          </button>
        ) : (
          <form onSubmit={excluirConta} className="grade-campos">
            <label className="largura-toda">
              Digite sua senha para confirmar
              <input
                type="password"
                value={senhaConta}
                onChange={e => setSenhaConta(e.target.value)}
                placeholder="Sua senha atual"
                required
              />
            </label>
            <div className="botoes-perigo">
              <button type="button" className="botao-neutro" onClick={() => setConfirmandoExclusao(false)}>
                Cancelar
              </button>
              <button type="submit" className="botao-perigo" disabled={excluindo}>
                {excluindo ? 'Excluindo…' : 'Excluir para sempre'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
