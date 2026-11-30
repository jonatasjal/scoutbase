// EsqueciSenha.jsx — 2 passos numa página só:
//   passo 1: digita o email -> backend guarda um token (em dev ele aparece aqui)
//   passo 2: veio ?token= na URL? -> form de NOVA SENHA que troca a senha
import {useState} from 'react'
import {Link, useSearchParams} from 'react-router-dom'
import {api} from '../api/client'
import './Login.css'        // reaproveita o visual do login (caixa-auth, erro, rodapé...)

export default function EsqueciSenha() {
    const [params] = useSearchParams()          // lê a query string a URL
    const tokenNaUrl = params.get('token')      // o token veio no link (ou null no passo 1)

    const[email, setEmail] = useState('')
    const[token, setToken] = useState(tokenNaUrl || '') // no passo 2 já vem preenchido
    const[senha, setSenha] = useState('')              
    const[erro, setErro] = useState(null)              // mensagem vermelha (falha)
    const[aviso, setAviso] = useState(null)            // mensagem de sucesso do passo 1
    const[tokenDev, setTokenDev] = useState(null)      // só em dev: o link do passo 2
    const[feito, setFeito] = useState(false)           // senhaa trocada = tela de confirmação
    const[carregando, setCarregando] = useState(false)

  // PASSO 1 — pedir o token
  async function pedirToken(e) {
    e.preventDefault()               // não deixa o form recarregar a página
    setErro(null); setAviso(null); setTokenDev(null)
    setCarregando(true)
    try {
      const r = await api('/auth/esqueci-senha', { method: 'POST', corpo: { email } })
      // A API responde SEMPRE igual, exista ou não a conta (não vazam emails)
      setAviso('Se existir uma conta com este e-mail, o link foi enviado.')
      // Em produção o link vai por email. Em dev (DEBUG=true) ele vem NA RESPOSTA:
      if (r.token) setTokenDev(r.token)
    } catch (e) {
      setErro(e.detail)              // ex.: "Sem resposta do servidor..."
    } finally {
      setCarregando(false)           // roda sempre (sucesso ou erro)
    }
  }

  // PASSO 2 - trocar a senha usando o token
  async function trocarSenha(e) {
    e.preventDefault()
    setErro(null); setAviso(null)
    setCarregando(true)
    try {
        await api('/auth/redefinir-senha', {method: 'POST', corpo: {token, senha}})
        setFeito(true)      // sucesso -> mostra a tela de confirmação
    } catch (e) {
        setErro(e.detail)   // 400 = 'Token inválido ou expirado'
    } finally{
        setCarregando(false)
    }
  }
  // sucesso no PASSO 2: em vez de formulario, só a confirmação + caminho pro login
  if(feito) {
    return (
        <div className = 'pagina auth'>
            <div className= 'caixa-auth'>
                <h1>Senha redefinida!</h1>
                <p className='rodape'>Sua nova senha já está valendo. Pode entrar.</p>
                <Link to = '/login'>Ir para o login</Link>
            </div>
        </div>
    )
  }

  // "Duas caras": com ?token= na URL = passo 2; sem = passo 1
  return (
    <div className="pagina auth">
      <form className="caixa-auth" onSubmit={tokenNaUrl ? trocarSenha : pedirToken}>
        <h1>{tokenNaUrl ? 'Nova senha' : 'Esqueci minha senha'}</h1>

        {tokenNaUrl ? (
          <>
            <label>
              Token recebido no e-mail
              <input value={token} onChange={e => setToken(e.target.value)} required />
            </label>

            <label>
              Nova senha
              <input type="password" value={senha} onChange={e => setSenha(e.target.value)} required minLength={8} />
            </label>
          </>
        ) : (
          <label>
            E-mail da sua conta
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required />
          </label>
        )}

        {erro && <p className="erro">{erro}</p>}
        {aviso && <p className="rodape">{aviso}</p>}

        <button type="submit" disabled={carregando}>
          {tokenNaUrl
            ? (carregando ? 'Salvando…' : 'Salvar nova senha')
            : (carregando ? 'Enviando…' : 'Enviar link de redefinição')}
        </button>

        {/* Só em dev: o DEBUG=true devolveu o token — clique leva ao passo 2 */}
        {tokenDev && (
          <p className="rodape">
            DEV: <Link to={`/esqueci-senha?token=${tokenDev}`}>abrir o passo 2 com este token</Link>
          </p>
        )}
        <p className="rodape">
          Lembrou a senha? <Link to="/login">Voltar pro login</Link>
        </p>
      </form>
    </div>
  )
}

