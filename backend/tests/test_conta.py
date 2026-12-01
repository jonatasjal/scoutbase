'''
O que os 7 testes cobrem: portões (401/403), o caminho feliz (204 → some da internet), que os outros não são 
afetados, a ordem das chaves estrangeiras (se eu errei a ordem, dá 500 — o teste pega), e o caso mais fino: apagar a 
conta do responsável sem matar a mensagem do filho.
'''
# ==========================================================================
# TESTES DA FASE 16 — DELETE /conta (LGPD): o direito ao apagamento
# - portoes: 401 sem token, 403 com senha errada
# - fluxo completo: apaga -> nao loga mais, perfil some, vitrine some
# - dados de OUTROS sobrevivem (apaga so quem pediu)
# - ordem das FK: atleta com dados ricos apaga sem 500 (integridade)
# - recibo de consentimento: apagar a mae NAO mata a mensagem do filho
# ==========================================================================

# Reusa os helpers das fases anteriores (conta -> login -> ficha / token)
from test_atletas import criar_atleta
from test_regras import logar_olheiro, logar_responsavel


# Mesmo formato do frontend: 'Bearer <cracha>' (com ESPACO)
def _cabecalho(token):
    return {'Authorization': f'Bearer {token}'}


# ---------------------------------------------------------------------------
# 1) Sem token = nao existe exclusao (rota exige login)
# ---------------------------------------------------------------------------
def test_excluir_sem_token_401(client):
    r = client.request('DELETE', '/conta', json ={'senha': 'qualquer123'})
    assert r.status_code == 401


# ---------------------------------------------------------------------------
# 2) Senha errada = 403, e a conta continua VIVA (nao morreu nada)
# ---------------------------------------------------------------------------
def test_excluir_senha_errada_403_e_conta_viva(client):
    criar_atleta(client, 'Ana', 'ana@teste.com', 'Zagueiro', 'Sub-17', 'SP')
    login = client.post('/auth/login', json = {'email': 'ana@teste.com', 'senha': 'senha123'})
    token = login.json()['access_token']

    r = client.request('DELETE', '/conta', json ={'senha': 'senhaERRADA'}, headers = _cabecalho(token))
    assert r.status_code == 403
    assert r.json()['detail'] == 'Senha incorreta'

    # prova de que NADA foi apagado: ela continua logando
    login = client.post('/auth/login', json = {'email': 'ana@teste.com', 'senha': 'senha123'})
    assert login.status_code == 200


# ---------------------------------------------------------------------------
# 3) Fluxo completo: apagou = sumiu de TODA parte do sistema
# ---------------------------------------------------------------------------
def test_fluxo_excluir_conta_completo(client):
    ficha = criar_atleta(client, 'Ana', 'ana@teste.com', 'Zagueiro', 'Sub-17', 'SP')
    login = client.post('/auth/login', json = {'email': 'ana@teste.com', 'senha': 'senha123'})
    token = login.json()['access_token']

    r = client.request('DELETE', '/conta', json ={'senha': 'senha123'}, headers = _cabecalho(token))
    assert r.status_code == 204          # 204 = deu certo, sem corpo na resposta

    # a senha antiga nao loga mais (a linha da conta nao existe)
    r = client.post('/auth/login', json = {'email': 'ana@teste.com', 'senha': 'senha123'})
    assert r.status_code == 401

    # o cracha antigo tambem nao vale (o usuario sumiu do banco)
    r = client.get('/auth/me', headers = _cabecalho(token))
    assert r.status_code == 401

    # o perfil publico some da internet
    r = client.get(f"/perfil/{ficha['id']}")
    assert r.status_code == 404

    # e a vitrine nao lista mais ninguem (só ela existia no teste)
    r = client.get('/atletas')
    assert r.json()['total'] == 0


# ---------------------------------------------------------------------------
# 4) Apagar a Ana nao mexe na Bia (apagamento individual)
# ---------------------------------------------------------------------------
def test_excluir_nao_mexe_nos_outros(client):
    ficha_b = criar_atleta(client, 'Bia', 'bia@teste.com', 'Atacante', 'Sub-15', 'RJ')
    criar_atleta(client, 'Ana', 'ana@teste.com', 'Zagueiro', 'Sub-17', 'SP')

    login = client.post('/auth/login', json = {'email': 'ana@teste.com', 'senha': 'senha123'})
    token = login.json()['access_token']
    client.request('DELETE', '/conta', json ={'senha': 'senha123'}, headers = _cabecalho(token))

    # Bia segue logando, com perfil e listada na vitrine
    r = client.post('/auth/login', json = {'email': 'bia@teste.com', 'senha': 'senha123'})
    assert r.status_code == 200
    r = client.get(f"/perfil/{ficha_b['id']}")
    assert r.status_code == 200
    r = client.get('/atletas')
    assert r.json()['total'] == 1


# ---------------------------------------------------------------------------
# 5) A prova da ORDEM das FK: atleta com estatistica + mensagem recebida +
#    visita. Se a ordem do 16.1 estiver errada, o commit da 500 aqui
#    (IntegrityError = banco barra a orfandade) — o 204 prova que nao tem
# ---------------------------------------------------------------------------
def test_excluir_atleta_com_dados_ricos(client):
    ficha = criar_atleta(client, 'Ana', 'ana@teste.com', 'Zagueiro', 'Sub-17', 'SP')
    login = client.post('/auth/login', json = {'email': 'ana@teste.com', 'senha': 'senha123'})
    token = login.json()['access_token']

    # estatistica propria (filha da ficha)
    r = client.post('/estatisticas', json = {
        'competicao': 'Copa Teste', 'temporada': '2026', 'metrica': 'gols', 'valor': 3,
    }, headers = _cabecalho(token))
    assert r.status_code == 201

    # outrem manda mensagem pra ela -> Ana vira DESTINATARIA (outra FK)
    ficha_b = criar_atleta(client, 'Bia', 'bia@teste.com', 'Atacante', 'Sub-15', 'RJ')
    login_b = client.post('/auth/login', json = {'email': 'bia@teste.com', 'senha': 'senha123'})
    token_b = login_b.json()['access_token']
    r = client.post('/mensagens',
        json = {'destinatario_id': ficha['usuario_id'], 'conteudo': 'oi Ana'},
        headers = _cabecalho(token_b))
    assert r.status_code == 201

    # visita de Bia no perfil de Ana -> linha em "visualizacao"
    client.get(f"/perfil/{ficha['id']}", headers = _cabecalho(token_b))

    # APAGA: ordem errada das FK = 500, nao 204
    r = client.request('DELETE', '/conta', json ={'senha': 'senha123'}, headers = _cabecalho(token))
    assert r.status_code == 204

    # sobrevivente: Bia continua no ar
    r = client.post('/auth/login', json = {'email': 'bia@teste.com', 'senha': 'senha123'})
    assert r.status_code == 200


# ---------------------------------------------------------------------------
# 6) Apagar o OLHEIRO some com o favorito, mas a ficha da ATLETA fica
# ---------------------------------------------------------------------------
def test_excluir_olheiro_preserva_atleta_favoritado(client):
    ficha = criar_atleta(client, 'Ana', 'ana@teste.com', 'Zagueiro', 'Sub-17', 'SP')
    token_olheiro = logar_olheiro(client)          # conta 'olheiro@teste.com'

    r = client.post(f"/atletas/{ficha['id']}/favoritar", headers = _cabecalho(token_olheiro))
    assert r.status_code == 201                    # linha em "favorito"

    r = client.request('DELETE', '/conta', json ={'senha': 'senha123'}, headers = _cabecalho(token_olheiro))
    assert r.status_code == 204                    # favorito morreu junto, sem 500

    # olheiro nao loga mais; Ana segue na vitrine
    r = client.post('/auth/login', json = {'email': 'olheiro@teste.com', 'senha': 'senha123'})
    assert r.status_code == 401
    r = client.get('/atletas')
    assert r.json()['total'] == 1


# ---------------------------------------------------------------------------
# 7) O caso LGPD mais fino: mae apaga a conta -> o VINCULO morre, mas a
#    mensagem do olheiro pro filho CONTINUA (com o recibo desligado = None)
# ---------------------------------------------------------------------------
def test_excluir_responsavel_preserva_mensagem_do_filho(client):
    filho = criar_atleta(client, 'Menor', 'menor@teste.com', 'Zagueiro', 'Sub-17', 'SP')
    token_mae = logar_responsavel(client)          # conta 'mae@teste.com'

    r = client.post('/responsaveis',
        json = {'atleta_id': filho['id'], 'parentesco': 'mae'},
        headers = _cabecalho(token_mae))
    assert r.status_code == 201                    # vinculo (recibo) criado

    token_olheiro = logar_olheiro(client)
    r = client.post('/mensagens',
        json = {'destinatario_id': filho['usuario_id'], 'conteudo': 'vi te no jogo'},
        headers = _cabecalho(token_olheiro))
    assert r.status_code == 201
    assert r.json()['consentimento_responsavel_id'] is not None   # recibo gravado

    # A MÃE apaga a conta: vinculo some, filho e mensagem ficam
    r = client.request('DELETE', '/conta', json ={'senha': 'senha123'}, headers = _cabecalho(token_mae))
    assert r.status_code == 204

    # a conversa do olheiro com o filho continua com 1 mensagem...
    r = client.get(f"/mensagens/conversa/{filho['usuario_id']}", headers = _cabecalho(token_olheiro))
    assert r.status_code == 200
    assert len(r.json()) == 1
    # ...mas o RECIBO (dado da mae) foi desligado da mensagem
    assert r.json()[0]['consentimento_responsavel_id'] is None

    # e a ficha do filho segue viva
    r = client.get(f"/perfil/{filho['id']}")
    assert r.status_code == 200