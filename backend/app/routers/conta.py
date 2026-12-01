# conta.py — o "direito ao apagamento" da LGPD: DELETE /conta
#
# Regra das chaves estrangeiras (FK): nada pode apontar para uma linha que
# já morreu. Como NÃO usamos ON DELETE CASCADE, apagamos FILHO ANTES DO PAI,
# na ordem exata abaixo. E com UM commit só no fim: se qualquer passo falhar,
# o rollback desfaz TUDO (transação = tudo ou nada).
import os

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.database import get_db
from app.deps import get_current_user
from app.models import (
    Atleta,
    Avaliacao,
    EstatisticaAtleta,
    Favorito,
    Mensagem,
    Olheiro,
    ResponsavelLegal,
    TipoOrigemVideo,
    Usuario,
    VideoAtleta,
    Visualizacao,
)
from app.schemas import ContaExclusaoEntrada
from app.security import verificar_senha
from app.routers.videos import PASTA_UPLOADS   # mesma pasta dos uploads (reuso)

router = APIRouter(prefix = '/conta', tags = ['conta'])

@router.delete('', status_code = 204)
def excluir_conta(
    dados: ContaExclusaoEntrada,
    db: Session = Depends(get_db),
    usuario: Usuario = Depends(get_current_user)    # precisa estar LOGADO
):
    # 1) Identidade: token já prova que é logaado; a senha prova que é o DONO
    # (se alguém roubar o token, sem a senha não consegue apagar a conta)
    if not verificar_senha(dados.senha, usuario.senha_hash):
        raise HTTPException(status_code = 403, detail = 'Senha incorreta')

    # 2) Acha meu perfil (1-1 com a conta; pode não existir - conta de olheiro sem perfil, por exemplo)
    atleta = db.query(Atleta).filter(Atleta.usuario_id == usuario.id).first()
    olheiro = db.query(Olheiro).filter(Olheiro.usuario_id == usuario.id).first()

    # 3a) Mensagens em que participei (enviadas ou recebidas) - apaga tudo, não só as minhas
    db.query(Mensagem).filter(
        (Mensagem.remetente_id == usuario.id) |
        (Mensagem.destinatario_id == usuario.id)
    ).delete(synchronize_session = False)

    # 3b) Se sou o RESPONSÁVEL LEGAL de algum atleta, asc onversas dos meus filhos guardam um "recibo"
    # apontando para o vínculo que vou apagar.O banco barra a exclusão se eu não apagar os filhos antes. 
    # Então apagamos só o "recibo" e o dado pessoal do responsável some,a mensagem do filho fica intacta
    ids_vinculos = [
        v.id for v in db.query(ResponsavelLegal)
        .filter(ResponsavelLegal.usuario_id == usuario.id).all()
    ]
    if ids_vinculos:
        db.query(Mensagem).filter(
            Mensagem.consentimento_responsavel_id.in_(ids_vinculos)
        ).update({'consentimento_responsavel_id': None}, synchronize_session = False)

    # 3c) Avaliações: as que EU dei + as que DERAM em mim (o meu perfil morre)
    condicoes_avaliacao = [Avaliacao.avaliador_id == usuario.id]
    if atleta:
        condicoes_avaliacao.append(
            (Avaliacao.avaliado_tipo == 'atleta') & (Avaliacao.avaliado_id == atleta.id)
        )
    if olheiro:
        condicoes_avaliacao.append(
            (Avaliacao.avaliado_tipo == 'olheiro') & (Avaliacao.avaliado_id == olheiro.id)
        )
    db.query(Avaliacao).filter(or_(*condicoes_avaliacao)).delete(synchronize_session = False)

    # 3d) Vsualizações: as que EU fiz + as que MEU perfil (views morrem junto)
    condicoes_view = [Visualizacao.usuario_visitante_id == usuario.id]
    if atleta:
        condicoes_view.append(Visualizacao.atleta_id == atleta.id)
    db.query(Visualizacao).filter(or_(*condicoes_view)).delete(synchronize_session = False)

    # 3e) Favoritos: os que EU mrquei como favorito + os que ME marcaram (minha ficha some)
    condicoes_fav = []
    if olheiro:
        condicoes_fav.append(Favorito.olheiro_id == olheiro.id)
    if atleta:
        condicoes_fav.append(Favorito.atleta_id == atleta.id)
    if condicoes_fav:
        db.query(Favorito).filter(or_(*condicoes_fav)).delete(synchronize_session = False)

    # 3f) Vínculos do responsável: os que EU assinei + os que apontam para mim
    condicoes_vinculo = [ResponsavelLegal.usuario_id == usuario.id]
    if atleta:
        condicoes_vinculo.append(ResponsavelLegal.atleta_id == atleta.id)
    db.query(ResponsavelLegal).filter(or_(*condicoes_vinculo)).delete(synchronize_session = False)

    # 3g) Se sou atleta: os ARQUIVOS de vídeo saem do disco (LGPD = dado
    #      pessoal também mora em arquivo), depois as linhas de vídeo e stats
    if atleta:
        videos = db.query(VideoAtleta).filter(VideoAtleta.atleta_id == atleta.id).all()
        for video in videos:
            # Só upload tem arquivo no disco; link_externo é só uma URL
            if video.tipo_origem == TipoOrigemVideo.arquivo_upload:
                caminho = os.path.join(PASTA_UPLOADS, os.path.basename(video.url_ou_caminho))
                try:
                    os.remove(caminho)
                except OSError:
                    pass   # arquivo já sumiu? não trava o resto do apagamento
        db.query(VideoAtleta).filter(VideoAtleta.atleta_id == atleta.id).delete(synchronize_session = False)
        db.query(EstatisticaAtleta).filter(EstatisticaAtleta.atleta_id == atleta.id).delete(synchronize_session = False)

    # 3h) O perfil (pai dos itens acima)
    if atleta:
        db.delete(atleta)
    if olheiro:
        db.delete(olheiro)

    # 3i) A conta em si (mãe de tudo — por último!)
    db.delete(usuario)

    db.commit()   # ÚNICO commit da requisição = uma transação: tudo ou nada
    return Response(status_code = 204)   # 204 = deu certo e não há o que devolver



