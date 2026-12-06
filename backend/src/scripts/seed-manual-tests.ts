/** Fixture aditiva e atômica para homologação; não altera registros preexistentes. */
import 'dotenv/config'
import { hash } from 'bcryptjs'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma-client/client.ts'
import { getBusinessDate } from '../utils/business-date.js'

if (process.env.NODE_ENV === 'production' || process.env.SEED_TEST_DATA !== '1') {
  throw new Error('Use somente em banco de desenvolvimento/homologação com SEED_TEST_DATA=1 e NODE_ENV diferente de production.')
}
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não foi definida')
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' }),
})
const password = 'Sertao@Teste2026!'
const day = (offset: number) => new Date(getBusinessDate().getTime() + offset * 86_400_000)

async function main() {
  const senhaHash = await hash(password, 12)
  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261205, 253)`
    // O administrador é o marcador do lote; a transação impede lotes incompletos.
    if (await tx.usuario.findUnique({ where: { email: 'admin@teste.example' } })) {
      return 'Lote já existe; nada alterado. Para repetir do zero, use outro banco descartável.'
    }
    const users = []
    for (const [prefix, nome, papel, address, disabled] of [
      ['admin', 'Admin Homologação', 'ADMINISTRADOR', true, false],
      ['voluntario', 'Voluntária Joana', 'VOLUNTARIO', true, false],
      ['ana', 'Ana Doadora', 'DOADOR', true, false],
      ['bruno', 'Bruno Doador', 'DOADOR', true, false],
      ['sem-endereco', 'Carla Sem Endereço', 'DOADOR', false, false],
      ['inativo', 'Doador Desativado', 'DOADOR', false, true],
    ] as const) {
      users.push(await tx.usuario.create({ data: {
        nome, papel, email: `${prefix}@teste.example`, senhaHash, telefone: '88900000000',
        desativadoEm: disabled ? day(-1) : null,
        preferenciasNotificacao: [],
        ...(address ? { endereco: { create: { logradouro: 'Rua de Homologação', numero: '100', bairro: 'Centro', cidade: 'Quixadá', uf: 'CE', cep: '63900000', pontoReferencia: 'Endereço fictício para testes' } } } : {}),
      } }))
    }
    const admin = users[0]!, volunteer = users[1]!, ana = users[2]!, bruno = users[3]!
    const items = []
    for (const [categoryName, entries] of [
      ['Alimentos [QA]', [['Arroz [QA]', 'kg', '100', '10'], ['Feijão [QA]', 'kg', '100', '40'], ['Óleo [QA]', 'L', '20', '40']]],
      ['Higiene [QA]', [['Sabonete [QA]', 'unidade', null, '0'], ['Creme dental [QA]', 'unidade', '20', '0']]],
      ['Educação [QA]', [['Caderno [QA]', 'unidade', '10', '10'], ['Lápis [QA]', 'unidade', null, '0']]],
    ] as const) {
      const category = await tx.categoria.upsert({ where: { nome: categoryName }, update: {}, create: { nome: categoryName } })
      for (const [nome, unidadeMedida, quantidadeMinima, opening] of entries) {
        const item = await tx.item.create({ data: { nome, unidadeMedida, categoriaId: category.id, quantidadeMinima, quantidadeAtual: opening } })
        items.push(item)
        if (Number(opening)) await tx.movimentacaoEstoque.create({ data: { itemId: item.id, responsavelId: admin.id, tipo: 'ENTRADA', quantidade: opening, ocorridaEm: day(-10), observacao: 'Saldo inicial [QA]' } })
      }
    }
    const campaigns = []
    for (let i = 0; i < 27; i++) {
      const special = ['Cesta do Sertão', 'Higiene Solidária', 'Volta às Aulas', 'Rascunho editável', 'Encerrada com histórico', 'Ativa futura', 'Ativa vencida', 'Rascunho para excluir', 'Sem prazo']
      const status = [3, 7].includes(i) ? 'RASCUNHO' : i === 4 ? 'ENCERRADA' : 'ATIVA'
      const selected = i === 1 ? [items[3]!, items[4]!] : i === 2 ? [items[5]!, items[6]!] : [items[0]!, items[1]!]
      campaigns.push(await tx.campanha.create({ data: {
        administradorId: admin.id, titulo: `[QA] ${special[i] ?? `Rede Solidária ${String(i).padStart(2, '0')}`}`,
        descricao: 'Arrecadação solidária para famílias do sertão de Quixadá. Dados fictícios de homologação.',
        inicioEm: day(i === 5 ? 10 : -15), encerraEm: i === 8 ? null : day([4, 6].includes(i) ? -1 : 60), status,
        motivoEncerramento: i === 4 ? 'Ciclo solidário concluído [QA]' : null,
        metas: { create: selected.map(item => ({ itemId: item.id, quantidadeMeta: '100' })) },
      } }))
    }
    const statuses = ['PENDENTE', 'CONFIRMADO', 'EM_ROTA', 'COLETADO', 'CONCLUIDO', 'CANCELADO', 'RECUSADO'] as const
    for (let i = 0; i < 28; i++) {
      const status = statuses[i % statuses.length]!
      const donor = i < 21 ? ana : bruno
      const finished = status === 'CONCLUIDO'
      const campaign = i === 4 ? campaigns[4]! : campaigns[0]!
      // Endereço da coleta é snapshot independente do endereço atual do perfil.
      const address = await tx.endereco.create({ data: { logradouro: 'Rua da Coleta Fictícia', numero: String(100 + i), bairro: 'Centro', cidade: 'Quixadá', uf: 'CE', cep: '63900000' } })
      await tx.doacao.create({ data: {
        doadorId: donor.id, campanhaId: campaign.id,
        status: finished ? 'EFETIVADA' : ['CANCELADO', 'RECUSADO'].includes(status) ? 'CANCELADA' : 'PENDENTE',
        criadaEm: new Date(day(-8).getTime() + i * 60000), efetivadaEm: finished ? day(-2) : null,
        itens: { create: [items[0]!, items[1]!].map(item => ({ itemId: item.id, quantidadePrevista: '10', quantidadeRecebida: finished ? '8' : '0' })) },
        agendamento: { create: { enderecoId: address.id, dataColeta: day(finished || ['CANCELADO', 'RECUSADO'].includes(status) ? -2 : 2), turno: i % 2 ? 'TARDE' : 'MANHA', status, observacoes: `[QA-${String(i + 1).padStart(2, '0')}] Coleta fictícia para ${donor.nome}`, criadoEm: new Date(day(-8).getTime() + i * 60000) } },
      } })
      if (finished) for (const item of [items[0]!, items[1]!]) {
        await tx.item.update({ where: { id: item.id }, data: { quantidadeAtual: { increment: 8 } } })
        await tx.movimentacaoEstoque.create({ data: { itemId: item.id, responsavelId: volunteer.id, tipo: 'ENTRADA', quantidade: '8', ocorridaEm: day(-2), observacao: `Entrada via conclusão [QA-${i + 1}]` } })
      }
    }
    // Saída histórica com contrapartida no saldo.
    await tx.item.update({ where: { id: items[2]!.id }, data: { quantidadeAtual: { decrement: 5 } } })
    await tx.movimentacaoEstoque.create({ data: { itemId: items[2]!.id, responsavelId: volunteer.id, tipo: 'SAIDA', quantidade: '5', ocorridaEm: day(-1), observacao: 'Distribuição fictícia a famílias [QA]' } })
    await tx.item.create({ data: { categoriaId: items[0]!.categoriaId, nome: 'Item desativado [QA]', unidadeMedida: 'unidade', ativo: false, aceito: false } })
    return 'Criados: 6 usuários, 3 categorias QA, 8 itens, 27 campanhas e 28 doações/agendamentos. Saldo = entradas − saídas.'
  }, { timeout: 60000 })
  console.log(result)
  console.log('Contas: admin, voluntario, ana, bruno, sem-endereco, inativo @teste.example; senha: ' + password)
}
try { await main() } finally { await prisma.$disconnect() }
