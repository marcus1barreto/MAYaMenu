const functions = require('firebase-functions/v1');
const {
  onDocumentCreated,
  onDocumentWritten,
} = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
const { getFirestore } = require('firebase-admin/firestore');
const crypto = require('crypto');
const util = require('util');
const scryptAsync = util.promisify(crypto.scrypt);
const {
  extrairIpConviavel,
  sanitizarChave,
  verificarBloqueioAtivo,
  calcularPayloadsFalha,
} = require('./rateLimiter');
const {
  normalizarEspecializacao,
  validarPerfilOperacionalParaEspecializacao,
  resolverPerfilOperacionalItem,
} = require('./especializacoes');
const {
  validarECalcularComposicaoServidor,
} = require('./composicaoEngine');
const {
  normalizarConfigSelfService,
  calcularLancamentoSelfService,
} = require('./selfServiceEngine');

admin.initializeApp();

// Utilitários de Hash seguro para PIN com salt e scrypt assíncrono (não bloqueia o event loop)
async function hashPin(pin, saltHex) {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derivedKey = await scryptAsync(String(pin).trim(), salt, 64);
  return {
    hash: Buffer.from(derivedKey).toString('hex'),
    salt,
  };
}

async function verifyPin(pin, storedHash, storedSalt) {
  if (!storedHash || !storedSalt || !pin) return false;
  try {
    const derivedKey = await scryptAsync(String(pin).trim(), storedSalt, 64);
    const keyBuffer = Buffer.from(Buffer.from(derivedKey).toString('hex'), 'hex');
    const hashBuffer = Buffer.from(storedHash, 'hex');
    if (keyBuffer.length !== hashBuffer.length) return false;
    return crypto.timingSafeEqual(keyBuffer, hashBuffer);
  } catch (err) {
    return false;
  }
}

// Usa exclusivamente o banco nomeado configurado pelo app. Nunca faz fallback silencioso
// para (default), pois isso dividiria os dados entre bancos diferentes.
function getDb() {
  return getFirestore('mayamenu-bd');
}

/**
 * Quando um documento em `restaurantes/{restId}` é criado, define o claim `owner`
 * no UID do usuário que criou o restaurante (campo `ownerId`).
 */
exports.setRestaurantOwnerClaims = onDocumentCreated({
  document: 'restaurantes/{restId}',
  database: 'mayamenu-bd',
  region: 'us-central1',
  retry: true,
}, async (event) => {
    const snap = event.data;
    if (!snap) return null;
    const data = snap.data();
    const ownerUid = data?.ownerId;
    const restId = event.params.restId;
    if (!ownerUid) {
      console.warn('Documento de restaurante criado sem ownerId.');
      return null;
    }
    try {
      const user = await admin.auth().getUser(ownerUid);
      const claims = { ...(user.customClaims || {}), role: 'owner', restauranteId: restId };
      await admin.auth().setCustomUserClaims(ownerUid, claims);
      console.info(`Custom claim 'owner' atribuído ao UID ${ownerUid} para restaurante ${restId}`);
    } catch (error) {
      console.error('Erro ao definir custom claims:', error);
      throw error;
    }
    return null;
  });

/**
 * Cloud Function HTTPS Callable para o Dono do restaurante atribuir
 * papéis (garcom ou cozinha) a membros da equipe.
 */
exports.setStaffRole = functions.https.onCall(async (data, context) => {
  // 1. Verifica se quem chamou está autenticado
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'É necessário estar autenticado para gerenciar equipe.'
    );
  }

  const callerUid = context.auth.uid;
  const { restauranteId, email, role, nome, fotoUrl, pin } = data || {};

  if (typeof restauranteId !== 'string' || !restauranteId.trim() || restauranteId.includes('/') ||
      typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 254 || !role) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Campos obrigatórios: restauranteId, email, role.'
    );
  }

  const pinDefinido = pin ? String(pin).trim() : null;
  if (!pinDefinido || !/^\d{4,6}$/.test(pinDefinido)) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'É obrigatório definir um PIN individual explícito de 4 a 6 dígitos para o colaborador.'
    );
  }

  if (role !== 'garcom' && role !== 'cozinha') {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'O papel (role) deve ser "garcom" ou "cozinha".'
    );
  }

  // 2. Valida se o chamador é dono do restaurante
  const firestoreDb = getDb();
  let restDoc = await firestoreDb.collection('restaurantes').doc(restauranteId).get();

  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', restauranteId).limit(1).get();
    if (!q.empty) {
      restDoc = q.docs[0];
    }
  }

  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }

  const realRestauranteId = restDoc.id;
  const restData = restDoc.data();
  const isSuperadmin = context.auth.token?.superadmin === true;
  // Blindagem contra vazamento horizontal: claims role=='owner' só valem para o restauranteId vinculado
  const isOwner = restData?.ownerId === callerUid;

  if (!isOwner && !isSuperadmin) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Apenas o dono do restaurante ou superadmin pode gerenciar membros da equipe.'
    );
  }
  if (!isSuperadmin) validarAcessoOperacionalPlano(restData);

  const nomeFormatado = String(nome || '').trim() || email.trim().split('@')[0];
  // A senha Firebase nunca é o PIN operacional. Conta nova recebe segredo aleatório
  // não compartilhado; o acesso de salão ocorre exclusivamente pelo fluxo PIN/crachá.
  const senhaInicialAleatoria = crypto.randomBytes(48).toString('base64url');

  // 3. Busca o usuário. Só cria uma conta quando o erro é realmente user-not-found;
  // falhas transitórias de Auth nunca devem disparar uma tentativa de criação alternativa.
  let targetUser;
  let usuarioCriado = false;
  try {
    targetUser = await admin.auth().getUserByEmail(email.trim().toLowerCase());
  } catch (err) {
    if (err.code !== 'auth/user-not-found') {
      throw new functions.https.HttpsError('unavailable', 'Não foi possível consultar a conta do colaborador no Firebase Auth.');
    }
    try {
      targetUser = await admin.auth().createUser({
        email: email.trim().toLowerCase(),
        password: senhaInicialAleatoria,
        displayName: nomeFormatado,
        ...(fotoUrl ? { photoURL: fotoUrl } : {}),
      });
      usuarioCriado = true;
      console.info(`Novo colaborador criado automaticamente: ${email} (UID: ${targetUser.uid})`);
    } catch (createErr) {
      console.error('Falha ao criar colaborador no Firebase Auth:', createErr);
      throw new functions.https.HttpsError(
        'internal',
        'Não foi possível registrar o usuário no sistema.'
      );
    }
  }

  // Impede downgrade de titular, SuperAdmin, patrocinador ou papel privilegiado.
  const roleAtual = targetUser.customClaims?.role;
  if (targetUser.uid === callerUid || targetUser.customClaims?.superadmin === true ||
      targetUser.customClaims?.patrocinadorId ||
      (roleAtual && !['garcom', 'cozinha'].includes(roleAtual))) {
    throw new functions.https.HttpsError('permission-denied', 'Esta conta não pode ser convertida em colaborador.');
  }
  const restaurantesDoUsuario = await firestoreDb.collection('restaurantes')
    .where('ownerId', '==', targetUser.uid).limit(1).get();
  if (!restaurantesDoUsuario.empty) {
    throw new functions.https.HttpsError('permission-denied', 'O e-mail informado já é titular de um estabelecimento.');
  }
  const restauranteAtual = targetUser.customClaims?.restauranteId;
  if (['owner', 'admin', 'garcom', 'cozinha'].includes(roleAtual) &&
      restauranteAtual && restauranteAtual !== realRestauranteId) {
    throw new functions.https.HttpsError('failed-precondition', 'Este usuário já está vinculado a outro restaurante. Remova o vínculo anterior antes de transferi-lo.');
  }
  // Só depois da autorização atualiza o perfil e a senha. Toda conta vinculada à equipe
  // recebe senha Firebase aleatória; a autenticação operacional é exclusivamente PIN/crachá.
  const updates = {};
  if (nomeFormatado && targetUser.displayName !== nomeFormatado) updates.displayName = nomeFormatado;
  if (fotoUrl) updates.photoURL = fotoUrl;
  if (!usuarioCriado) updates.password = senhaInicialAleatoria;
  if (Object.keys(updates).length > 0) {
    targetUser = await admin.auth().updateUser(targetUser.uid, updates);
  }

  // 4. Gera token seguro para Crachá QR Code (para login rápido com câmera)
  const crachaToken = crypto.randomBytes(16).toString('hex');

  // 5. Registra primeiro o estado efetivo no Firestore.
  // As Rules e o backend passam a negar imediatamente o cargo antigo, mesmo que
  // o ID token anterior ainda esteja válido enquanto o Auth atualiza as claims.
  const docMembro = {
    uid: targetUser.uid,
    email: targetUser.email,
    nome: nomeFormatado,
    role,
    ativo: true,
    fotoUrl: fotoUrl || targetUser.photoURL || null,
    crachaToken,
    atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
  };
  // Hasheia o PIN individual explícito com salt scrypt assíncrono (nunca armazena em texto puro)
  const { hash: pinHash, salt: pinSalt } = await hashPin(pinDefinido);
  docMembro.pinHash = pinHash;
  docMembro.pinSalt = pinSalt;

  await restDoc.ref
    .collection('equipe')
    .doc(targetUser.uid)
    .set(docMembro, { merge: true });

  // 6. Atualiza as claims depois do vínculo persistido. Se o Auth falhar,
  // o documento atual continua sendo a fonte de autorização e falha fechado.
  const newClaims = {
    ...(targetUser.customClaims || {}),
    role,
    restauranteId: realRestauranteId,
  };
  delete newClaims.superadmin;
  await admin.auth().setCustomUserClaims(targetUser.uid, newClaims);

  console.info(`Papel '${role}' atribuído a ${email} (UID: ${targetUser.uid}) no restaurante ${realRestauranteId}`);

  return {
    sucesso: true,
    uid: targetUser.uid,
    email: targetUser.email,
    nome: nomeFormatado,
    role,
    crachaToken,
    fotoUrl: fotoUrl || targetUser.photoURL || null,
  };
});

/**
 * Cloud Function HTTPS Callable para remover um membro da equipe
 */
exports.removeStaffMember = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'Requer autenticação.');
  }

  const callerUid = context.auth.uid;
  const { restauranteId, uid } = data || {};

  if (!restauranteId || !uid) {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId e uid são obrigatórios.');
  }

  const firestoreDb = getDb();
  let restDoc = await firestoreDb.collection('restaurantes').doc(restauranteId).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', restauranteId).limit(1).get();
    if (!q.empty) {
      restDoc = q.docs[0];
    }
  }
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }

  const isSuperadmin = context.auth.token?.superadmin === true;
  const isOwner = restDoc.data()?.ownerId === callerUid;

  if (!isOwner && !isSuperadmin) {
    throw new functions.https.HttpsError('permission-denied', 'Permissão negada.');
  }

  const membroRef = restDoc.ref.collection('equipe').doc(String(uid));
  const membroSnap = await membroRef.get();
  if (!membroSnap.exists) {
    throw new functions.https.HttpsError('not-found', 'Colaborador não encontrado neste restaurante.');
  }

  const targetUser = await admin.auth().getUser(String(uid));
  if (targetUser.customClaims?.superadmin === true) {
    throw new functions.https.HttpsError('permission-denied', 'Uma conta SuperAdmin não pode ser removida como colaborador.');
  }
  const restaurantesDoUsuario = await firestoreDb.collection('restaurantes')
    .where('ownerId', '==', String(uid)).limit(1).get();
  if (!restaurantesDoUsuario.empty) {
    throw new functions.https.HttpsError('permission-denied', 'A conta é titular de um estabelecimento e não pode ser removida como colaborador.');
  }

  // Remove primeiro o vínculo persistido para que Rules e backend neguem acesso
  // imediatamente, mesmo se a atualização posterior do Firebase Auth falhar.
  await membroRef.delete();

  // Só revoga claims quando elas pertencem ao tenant deste vínculo.
  if (targetUser.customClaims?.restauranteId === restDoc.id) {
    const claimsRestantes = { ...(targetUser.customClaims || {}) };
    delete claimsRestantes.role;
    delete claimsRestantes.restauranteId;
    await admin.auth().setCustomUserClaims(String(uid), claimsRestantes);
    await admin.auth().revokeRefreshTokens(String(uid));
  }

  return { sucesso: true };
});

function validarMembroEquipeParaLogin(membroData, membroDocId) {
  return Boolean(
    membroData
    && membroData.ativo === true
    && membroData.uid === membroDocId
    && membroData.tipo !== 'qr_setor'
    && membroData.ocultoListaPin !== true
    && ['garcom', 'cozinha'].includes(membroData.role)
  );
}

/**
 * Cloud Function HTTPS Callable para autenticação rápida via QR Code de Crachá
 */
exports.loginComCracha = functions.https.onCall(async (data, context) => {
  const { restauranteId, crachaToken } = data || {};
  if (typeof restauranteId !== 'string' || !restauranteId.trim() || restauranteId.length > 128 ||
      typeof crachaToken !== 'string' || !/^[a-f0-9]{32}$/i.test(crachaToken)) {
    throw new functions.https.HttpsError('invalid-argument', 'Restaurante ou credencial de crachá inválidos.');
  }

  const firestoreDb = getDb();
  let restDoc = await firestoreDb.collection('restaurantes').doc(restauranteId).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', restauranteId).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }
  validarAcessoOperacionalPlano(restDoc.data() || {});

  // Busca membro com o crachaToken informado
  const equipeSnap = await restDoc.ref.collection('equipe').where('crachaToken', '==', crachaToken).limit(1).get();
  if (equipeSnap.empty) {
    throw new functions.https.HttpsError('not-found', 'Crachá inválido ou não encontrado.');
  }

  const membroDoc = equipeSnap.docs[0];
  const membroData = membroDoc.data();
  if (!validarMembroEquipeParaLogin(membroData, membroDoc.id)) {
    throw new functions.https.HttpsError('permission-denied', 'Crachá revogado ou colaborador inativo.');
  }

  // Gera um custom token somente com papel persistido e validado no tenant.
  const customToken = await admin.auth().createCustomToken(membroDoc.id, {
    role: membroData.role,
    restauranteId: restDoc.id,
  });

  return {
    sucesso: true,
    token: customToken,
    restauranteId: restDoc.id,
    membro: {
      uid: membroData.uid,
      nome: membroData.nome,
      role: membroData.role,
      fotoUrl: membroData.fotoUrl || null,
    },
  };
});

/**
 * Cloud Function HTTPS Callable para autenticação rápida via PIN (4 a 6 dígitos)
 * Protegida com rate limiting atômico simultâneo (IP e Colaborador)
 * e validação estrita exclusiva de hash scrypt + salt (rejeita texto puro).
 */
async function executarLoginComPin(firestoreDb, data, rawRequest) {
  const { restauranteId, pin, colaboradorId } = data || {};
  if (typeof restauranteId !== 'string' || !restauranteId.trim() || restauranteId.length > 128 ||
      typeof colaboradorId !== 'string' || !colaboradorId.trim() || colaboradorId.length > 128 ||
      colaboradorId.includes('/') || typeof pin !== 'string' || !/^\d{4,6}$/.test(pin.trim())) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Restaurante, colaborador ou PIN inválido para autenticação individual.'
    );
  }

  let restDoc = await firestoreDb.collection('restaurantes').doc(restauranteId).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', restauranteId).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }
  validarAcessoOperacionalPlano(restDoc.data() || {});

  const realRestauranteId = restDoc.id;
  const pinLimpo = String(pin).trim();
  const agora = Date.now();

  // 1. Extração segura de IP contra falsificação e spoofing de cabeçalhos
  const clientIp = extrairIpConviavel(rawRequest);
  const ipKey = sanitizarChave(clientIp);

  // Rate limits rastreados em 3 chaves no Firestore:
  const ipRateLimitRef = restDoc.ref.collection('_pin_rate_limits').doc(`ip_${ipKey}`);
  const userRateLimitRef = restDoc.ref.collection('_pin_rate_limits').doc(`user_${sanitizarChave(colaboradorId)}`);
  const globalRestRateLimitRef = restDoc.ref.collection('_pin_rate_limits').doc('tenant_global');

  // 2. Busca os dados do colaborador para validação do hash scrypt + salt
  const memDoc = await restDoc.ref.collection('equipe').doc(String(colaboradorId)).get();
  const mData = memDoc.exists ? (memDoc.data() || {}) : {};
  const membroElegivel = memDoc.exists && validarMembroEquipeParaLogin(mData, memDoc.id);

  // 3. Pré-checagem transacional: rejeita IP/usuário/tenant bloqueados ANTES do scrypt,
  // evitando custo criptográfico repetido em tentativas já bloqueadas.
  await firestoreDb.runTransaction(async (t) => {
    const [ipDoc, userDoc, globalDoc] = await Promise.all([
      t.get(ipRateLimitRef), t.get(userRateLimitRef), t.get(globalRestRateLimitRef),
    ]);
    const bloqueio = verificarBloqueioAtivo({
      ipData: ipDoc.exists ? ipDoc.data() : null,
      userData: userDoc.exists ? userDoc.data() : null,
      globalData: globalDoc.exists ? globalDoc.data() : null,
      agora,
    });
    if (bloqueio.bloqueado) {
      throw new functions.https.HttpsError('resource-exhausted', bloqueio.mensagem);
    }
  });

  const pinCorreto = Boolean(
    membroElegivel
    && typeof mData.pinHash === 'string'
    && typeof mData.pinSalt === 'string'
    && (await verifyPin(pinLimpo, mData.pinHash, mData.pinSalt))
  );

  // 4. Revalida e grava contadores na transação final para fechar a janela de concorrência.
  await firestoreDb.runTransaction(async (t) => {
    const [curIpDoc, curUserDoc, curGlobalDoc] = await Promise.all([
      t.get(ipRateLimitRef), t.get(userRateLimitRef), t.get(globalRestRateLimitRef),
    ]);
    const curIpData = curIpDoc.exists ? curIpDoc.data() : null;
    const curUserData = curUserDoc.exists ? curUserDoc.data() : null;
    const curGlobalData = curGlobalDoc.exists ? curGlobalDoc.data() : null;
    const bloqueioTransacional = verificarBloqueioAtivo({
      ipData: curIpData, userData: curUserData, globalData: curGlobalData, agora,
    });
    if (bloqueioTransacional.bloqueado) {
      throw new functions.https.HttpsError('resource-exhausted', bloqueioTransacional.mensagem);
    }

    if (!pinCorreto) {
      const { ipPayload, userPayload, globalPayload } = calcularPayloadsFalha({
        curIpData: curIpData || {},
        curUserData: curUserData || {},
        curGlobalData: curGlobalData || {},
        agora,
      });
      t.set(ipRateLimitRef, ipPayload, { merge: true });
      t.set(userRateLimitRef, userPayload, { merge: true });
      t.set(globalRestRateLimitRef, globalPayload, { merge: true });
    } else {
      // Limpa apenas o contador do colaborador; preserva a janela por IP para evitar
      // que um login válido zere tentativas de força bruta contra outros colaboradores.
      t.delete(userRateLimitRef);
    }
  });

  // Se falhou na validação de PIN, contadores e bloqueios já foram persistidos atomicamente.
  if (!pinCorreto) {
    throw new functions.https.HttpsError('permission-denied', 'PIN incorreto para este colaborador.');
  }

  // 4. Se o login foi bem-sucedido: extrai dados e emite token
  const targetUid = memDoc.id;
  const targetRole = mData.role;
  const targetNome = mData.nome || 'Colaborador';
  const targetFoto = mData.fotoUrl || null;

  // Gera token customizado do Firebase Auth com as claims reais
  const customToken = await admin.auth().createCustomToken(targetUid, {
    role: targetRole,
    restauranteId: realRestauranteId,
  });

  return {
    sucesso: true,
    token: customToken,
    restauranteId: realRestauranteId,
    membro: {
      uid: targetUid,
      nome: targetNome,
      role: targetRole,
      fotoUrl: targetFoto,
    },
  };
}

exports.loginComPin = functions.https.onCall(async (data, context) => {
  return executarLoginComPin(getDb(), data, context.rawRequest);
});

/**
 * Cloud Function HTTPS Callable para listar equipe operacional pública
 * (Retorna apenas nome, foto, cargo e ID - sem expor PIN ou e-mail)
 */
exports.listarEquipePublica = functions.https.onCall(async (data, context) => {
  const { restauranteId, role } = data || {};
  if (typeof restauranteId !== 'string' || !restauranteId.trim() || restauranteId.length > 128 ||
      !['garcom', 'cozinha'].includes(role)) {
    throw new functions.https.HttpsError('invalid-argument', 'Restaurante e perfil operacional válidos são obrigatórios.');
  }

  const firestoreDb = getDb();
  let restDoc = await firestoreDb.collection('restaurantes').doc(restauranteId).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', restauranteId).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) {
    return { membros: [] };
  }
  validarAcessoOperacionalPlano(restDoc.data() || {});

  let q = restDoc.ref.collection('equipe');
  if (role) {
    q = q.where('role', '==', role);
  }

  const snap = await q.get();
  const membros = [];

  snap.forEach((d) => {
    const m = d.data() || {};
    if (m.ativo !== true || !['garcom', 'cozinha'].includes(m.role) || m.uid !== d.id) return;
    if (m.tipo === 'qr_setor' || m.ocultoListaPin === true || String(d.id).startsWith('qr_setor_')) return;
    membros.push({
      id: d.id,
      uid: m.uid || d.id,
      nome: m.nome || 'Colaborador',
      role: m.role || 'garcom',
      fotoUrl: m.fotoUrl || null,
      statusTurno: ['em_servico', 'pausa', 'fora_de_turno'].includes(m.statusTurno)
        ? m.statusTurno
        : 'fora_de_turno',
    });
  });

  membros.sort((a, b) => a.nome.localeCompare(b.nome));
  return { membros };
});

const SETORES_QR_ACESSO = ['cozinha', 'garcom', 'admin'];

function buildQrSetorStaffDocId(setor, restDocId) {
  return `qr_setor_${setor}_${restDocId}`.slice(0, 128);
}

async function resolveRestauranteDocPorIdOuSlug(firestoreDb, restauranteId) {
  let restDoc = await firestoreDb.collection('restaurantes').doc(restauranteId).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', restauranteId).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  return restDoc;
}

/**
 * Gerencia emissão, rotação e revogação dos QR Codes de acesso rápido por setor
 * (`cozinha`, `garcom`, `admin`). Armazena exclusivamente hash SHA-256 no banco.
 */
async function executarGerenciarQrAcessoSetor(firestoreDb, authUid, authToken, payload, authApi = null) {
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }

  const { restauranteId, setor, acao } = payload || {};
  if (typeof restauranteId !== 'string' || !restauranteId.trim() || restauranteId.length > 128 ||
      !SETORES_QR_ACESSO.includes(setor) ||
      !['emitir', 'rotacionar', 'revogar'].includes(acao)) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Parâmetros inválidos. Informe restauranteId, setor (cozinha, garcom, admin) e acao (emitir, rotacionar, revogar).'
    );
  }

  const restDoc = await resolveRestauranteDocPorIdOuSlug(firestoreDb, restauranteId.trim());
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Estabelecimento não encontrado.');
  }

  const restDataInicial = restDoc.data() || {};
  const isSuperadmin = authToken?.superadmin === true;
  const isOwner = restDataInicial.ownerId === authUid;
  if (!isOwner && !isSuperadmin) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Apenas o proprietário do estabelecimento pode gerenciar os QR codes de setor.'
    );
  }
  if (!isSuperadmin && acao !== 'revogar' && setor !== 'admin') validarAcessoOperacionalPlano(restDataInicial);

  const tokenGerado = acao === 'revogar' ? null : crypto.randomBytes(24).toString('hex');
  const agoraIso = new Date().toISOString();
  // Todos os setores (incluindo 'admin') usam UID sintético isolado e revogável em equipe/
  const staffDocId = buildQrSetorStaffDocId(setor, restDoc.id);
  let novaVersao = 1;
  let slugAtual = restDataInicial.slug || restDoc.id;

  await firestoreDb.runTransaction(async (t) => {
    const snap = await t.get(restDoc.ref);
    if (!snap.exists) {
      throw new functions.https.HttpsError('not-found', 'Estabelecimento não encontrado.');
    }
    const rData = snap.data() || {};
    slugAtual = rData.slug || restDoc.id;

    const acessosAtuais = (rData.acessosSetores && typeof rData.acessosSetores === 'object')
      ? rData.acessosSetores
      : {};
    const setorAtual = (acessosAtuais[setor] && typeof acessosAtuais[setor] === 'object')
      ? acessosAtuais[setor]
      : {};
    const versaoAnterior = Number.isFinite(Number(setorAtual.versao)) ? Number(setorAtual.versao) : 0;
    novaVersao = versaoAnterior + 1;

    const setorPayload = acao === 'revogar'
      ? {
          ativo: false,
          versao: novaVersao,
          atualizadoEm: agoraIso,
          revogadoEm: agoraIso,
          atualizadoPor: authUid,
        }
      : {
          ativo: true,
          hash: hashQrCredencial(tokenGerado),
          versao: novaVersao,
          atualizadoEm: agoraIso,
          atualizadoPor: authUid,
        };

    t.set(
      restDoc.ref,
      {
        acessosSetores: {
          ...acessosAtuais,
          [setor]: setorPayload,
        },
      },
      { merge: true }
    );

    if (staffDocId) {
      const staffRef = restDoc.ref.collection('equipe').doc(staffDocId);
      const nomeSetor =
        setor === 'cozinha'
          ? 'Acesso QR Cozinha'
          : setor === 'garcom'
            ? 'Acesso QR Salão'
            : 'Acesso QR Admin Operacional';
      t.set(
        staffRef,
        {
          uid: staffDocId,
          role: setor,
          nome: nomeSetor,
          ativo: acao !== 'revogar',
          tipo: 'qr_setor',
          ocultoListaPin: true,
          versaoSetor: novaVersao,
          atualizadoEm: agoraIso,
        },
        { merge: true }
      );
    }
  });

  if (staffDocId && (acao === 'revogar' || acao === 'rotacionar')) {
    const firebaseAuth = authApi || admin.auth();
    if (firebaseAuth && typeof firebaseAuth.revokeRefreshTokens === 'function') {
      await firebaseAuth.revokeRefreshTokens(staffDocId).catch(() => {});
    }
  }

  const resposta = {
    sucesso: true,
    acao,
    setor,
    ativo: acao !== 'revogar',
    versao: novaVersao,
    restauranteId: restDoc.id,
    slug: slugAtual,
  };
  if (tokenGerado) {
    resposta.token = tokenGerado;
  }
  return resposta;
}

exports.gerenciarQrAcessoSetor = functions.https.onCall(async (data, context) => {
  return executarGerenciarQrAcessoSetor(getDb(), context.auth?.uid, context.auth?.token, data);
});

/**
 * Autentica um dispositivo via QR Code de setor (`cozinha`, `garcom`, `admin`).
 * Protegido com rate limiting atômico de 3 camadas e comparação de hash em tempo constante.
 */
async function executarLoginComQrSetor(firestoreDb, data, rawRequest, authApi = null) {
  const { restauranteId, setor, token } = data || {};
  const tokenLimpo = typeof token === 'string' ? token.trim() : '';

  if (typeof restauranteId !== 'string' || !restauranteId.trim() || restauranteId.length > 128 ||
      !SETORES_QR_ACESSO.includes(setor) ||
      !tokenLimpo || tokenLimpo.length < 16 || tokenLimpo.length > 256) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'QR Code de setor inválido ou malformado.'
    );
  }

  const restDoc = await resolveRestauranteDocPorIdOuSlug(firestoreDb, restauranteId.trim());
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Estabelecimento não encontrado.');
  }

  const realRestauranteId = restDoc.id;
  const restData = restDoc.data() || {};
  if (setor !== 'admin') validarAcessoOperacionalPlano(restData);
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Estabelecimento suspenso. Acesso por QR de setor temporariamente bloqueado.'
    );
  }
  const agora = Date.now();
  const clientIp = extrairIpConviavel(rawRequest);
  const ipKey = sanitizarChave(clientIp);

  const ipRateLimitRef = restDoc.ref.collection('_pin_rate_limits').doc(`ip_qr_${ipKey}`);
  const userRateLimitRef = restDoc.ref.collection('_pin_rate_limits').doc(`setor_qr_${sanitizarChave(setor)}`);
  const globalRestRateLimitRef = restDoc.ref.collection('_pin_rate_limits').doc('tenant_global');

  await firestoreDb.runTransaction(async (t) => {
    const [ipDoc, userDoc, globalDoc] = await Promise.all([
      t.get(ipRateLimitRef), t.get(userRateLimitRef), t.get(globalRestRateLimitRef),
    ]);
    const bloqueio = verificarBloqueioAtivo({
      ipData: ipDoc.exists ? ipDoc.data() : null,
      userData: userDoc.exists ? userDoc.data() : null,
      globalData: globalDoc.exists ? globalDoc.data() : null,
      agora,
    });
    if (bloqueio.bloqueado) {
      throw new functions.https.HttpsError('resource-exhausted', bloqueio.mensagem);
    }
  });

  const setorCfg = (restData.acessosSetores && typeof restData.acessosSetores === 'object')
    ? restData.acessosSetores[setor]
    : null;
  const hashRecebido = hashQrCredencial(tokenLimpo);
  let credencialValida = Boolean(
    setorCfg
    && setorCfg.ativo === true
    && typeof setorCfg.hash === 'string'
    && compararSegredoConstante(hashRecebido, setorCfg.hash)
  );

  let targetUid = null;
  const targetRole = setor;

  if (credencialValida) {
    const staffDocId = buildQrSetorStaffDocId(setor, realRestauranteId);
    const staffSnap = await restDoc.ref.collection('equipe').doc(staffDocId).get();
    const sData = staffSnap.exists ? (staffSnap.data() || {}) : {};
    if (staffSnap.exists && sData.ativo === true && sData.role === setor && sData.tipo === 'qr_setor') {
      targetUid = staffDocId;
    } else {
      credencialValida = false;
    }
  }

  await firestoreDb.runTransaction(async (t) => {
    const [curIpDoc, curUserDoc, curGlobalDoc] = await Promise.all([
      t.get(ipRateLimitRef), t.get(userRateLimitRef), t.get(globalRestRateLimitRef),
    ]);
    const curIpData = curIpDoc.exists ? curIpDoc.data() : null;
    const curUserData = curUserDoc.exists ? curUserDoc.data() : null;
    const curGlobalData = curGlobalDoc.exists ? curGlobalDoc.data() : null;
    const bloqueioTransacional = verificarBloqueioAtivo({
      ipData: curIpData, userData: curUserData, globalData: curGlobalData, agora,
    });
    if (bloqueioTransacional.bloqueado) {
      throw new functions.https.HttpsError('resource-exhausted', bloqueioTransacional.mensagem);
    }

    if (!credencialValida) {
      const { ipPayload, userPayload, globalPayload } = calcularPayloadsFalha({
        curIpData: curIpData || {},
        curUserData: curUserData || {},
        curGlobalData: curGlobalData || {},
        agora,
      });
      t.set(ipRateLimitRef, ipPayload, { merge: true });
      t.set(userRateLimitRef, userPayload, { merge: true });
      t.set(globalRestRateLimitRef, globalPayload, { merge: true });
    } else {
      // Preserva a janela por IP para impedir reset de força bruta com credencial válida de outro setor.
      t.delete(userRateLimitRef);
    }
  });

  if (!credencialValida || !targetUid) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'QR Code de acesso inválido, expirado ou desativado pelo estabelecimento.'
    );
  }

  const firebaseAuth = authApi || admin.auth();
  const customToken = await firebaseAuth.createCustomToken(targetUid, {
    role: targetRole,
    restauranteId: realRestauranteId,
    acessoQrSetor: setor,
  });

  return {
    sucesso: true,
    token: customToken,
    restauranteId: realRestauranteId,
    slug: restData.slug || realRestauranteId,
    setor,
    role: targetRole,
  };
}

exports.loginComQrSetor = functions.https.onCall(async (data, context) => {
  return executarLoginComQrSetor(getDb(), data, context.rawRequest);
});

/**
 * Cloud Function HTTPS Callable para o Dono alterar o PIN de um membro
 */
exports.atualizarPinColaborador = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }

  const { restauranteId, membroUid, novoPin } = data || {};
  if (typeof restauranteId !== 'string' || !restauranteId.trim() || restauranteId.length > 128 ||
      typeof membroUid !== 'string' || !membroUid.trim() || membroUid.length > 128 || membroUid.includes('/') ||
      typeof novoPin !== 'string') {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId, membroUid e novoPin são obrigatórios.');
  }

  const pinLimpo = String(novoPin).trim();
  if (!/^\d{4,6}$/.test(pinLimpo)) {
    throw new functions.https.HttpsError('invalid-argument', 'O PIN deve conter de 4 a 6 números.');
  }

  const firestoreDb = getDb();
  let restDoc = await firestoreDb.collection('restaurantes').doc(restauranteId).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', restauranteId).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }

  const realRestauranteId = restDoc.id;
  const restData = restDoc.data() || {};
  const isSuperadmin = context.auth.token?.superadmin === true;
  // Blindagem contra vazamento horizontal: claim role=='owner' só autoriza para o seu próprio restauranteId
  // Titularidade é determinada pelo ownerId persistido, não por claim potencialmente obsoleto.
  const isOwner = restData.ownerId === context.auth.uid;

  if (!isOwner && !isSuperadmin) {
    throw new functions.https.HttpsError('permission-denied', 'Apenas o dono deste restaurante ou superadmin pode alterar o PIN.');
  }

  const membroRef = restDoc.ref.collection('equipe').doc(membroUid);
  const membroSnap = await membroRef.get();
  const membroData = membroSnap.exists ? (membroSnap.data() || {}) : {};
  if (!membroSnap.exists || membroData.uid !== membroUid ||
      membroData.ativo !== true || !['garcom', 'cozinha'].includes(membroData.role)) {
    throw new functions.https.HttpsError('not-found', 'Colaborador ativo não encontrado neste restaurante.');
  }

  // Gera hash e salt criptográfico seguro assíncrono (elimina texto puro).
  const { hash: pinHash, salt: pinSalt } = await hashPin(pinLimpo);
  await membroRef.update({
    pinHash,
    pinSalt,
    pin: admin.firestore.FieldValue.delete(), // remove campo legado em texto puro se existir
    atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
  });

  // Retorna status sem refletir o PIN em texto claro na resposta
  return { sucesso: true };
});


const PEDIDO_ID_REGEX = /^[a-zA-Z0-9_-]{8,80}$/;
const STATUS_COMANDA_PERMITIDOS = new Set(['pedindo', 'aguardando_pratos']);
const MAX_SUBTOTAL_CENTAVOS = 5000000; // R$ 50.000,00 limite operacional por pedido
const MESA_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 horas

function getMesaTokenSecret() {
  const secret = process.env.MESA_SESSION_SECRET;
  if (!secret || typeof secret !== 'string' || secret.length < 32) {
    throw new functions.https.HttpsError(
      'internal',
      'Segredo de sessão de mesa não configurado corretamente.'
    );
  }
  return secret;
}

function compararSegredoConstante(valorA, valorB) {
  if (typeof valorA !== 'string' || typeof valorB !== 'string' || !valorA || !valorB) {
    return false;
  }
  const bufA = Buffer.from(valorA, 'utf8');
  const bufB = Buffer.from(valorB, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function assinarMesaToken(restauranteId, mesaStr, authUid, expMillis, qrVersao = 1) {
  const versao = Number.isInteger(Number(qrVersao)) && Number(qrVersao) >= 1 ? Number(qrVersao) : 1;
  const payload = `${restauranteId}:${mesaStr}:${authUid}:${expMillis}:${versao}`;
  const sig = crypto
    .createHmac('sha256', getMesaTokenSecret())
    .update(payload)
    .digest('hex');
  return `${expMillis}.${versao}.${sig}`;
}

function verificarMesaToken(mesaToken, restauranteId, mesaStr, authUid, qrVersaoEsperada) {
  if (typeof mesaToken !== 'string' || !mesaToken.includes('.')) {
    return false;
  }
  const partes = mesaToken.split('.');
  if (partes.length !== 3) {
    return false;
  }
  const [expRaw, versaoRaw, sigRaw] = partes;
  const expMillis = Number(expRaw);
  const versao = Number(versaoRaw);
  if (!Number.isInteger(expMillis) || expMillis < Date.now()) {
    return false;
  }
  if (!Number.isInteger(versao) || versao < 1) {
    return false;
  }
  if (qrVersaoEsperada !== undefined && versao !== Number(qrVersaoEsperada)) {
    return false;
  }
  if (!/^[a-f0-9]{64}$/i.test(sigRaw)) {
    return false;
  }
  const esperado = assinarMesaToken(restauranteId, mesaStr, authUid, expMillis, versao).split('.')[2];
  try {
    return crypto.timingSafeEqual(Buffer.from(sigRaw, 'hex'), Buffer.from(esperado, 'hex'));
  } catch {
    return false;
  }
}

function assinarCodigoComandaSelfService(restauranteId, mesaStr, clienteId, expMillis) {
  const payload = `cmd_ss_v1:${restauranteId}:${mesaStr}:${clienteId}:${expMillis}`;
  const sig = crypto
    .createHmac('sha256', getMesaTokenSecret())
    .update(payload)
    .digest('hex');
  return `MAYACMD1.${restauranteId}.${mesaStr}.${clienteId}.${expMillis}.${sig}`;
}

function decodificarEVerificarCodigoComandaQr(rawCodigo, restauranteIdEsperado) {
  if (typeof rawCodigo !== 'string') {
    throw new functions.https.HttpsError('permission-denied', 'QR da comanda inválido.');
  }
  const partes = rawCodigo.trim().split('.');
  if (partes.length !== 6 || partes[0] !== 'MAYACMD1') {
    throw new functions.https.HttpsError('permission-denied', 'Formato do QR da comanda inválido.');
  }
  const [, restId, mesaRaw, clienteIdRaw, expRaw, sigRaw] = partes;
  if (!restId || restId !== String(restauranteIdEsperado)) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Este QR pertence a outro estabelecimento.'
    );
  }
  const { mesaId: mesaStr, numero: mesaNumero } = normalizarMesaIdentificador(mesaRaw);
  const clienteId = normalizarIdDocumentoOperacional(clienteIdRaw, 'Identificador da comanda');
  const expMillis = Number(expRaw);
  if (!Number.isInteger(expMillis) || expMillis < Date.now()) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'QR da comanda expirado. Peça ao cliente para atualizar na tela.'
    );
  }
  if (!/^[a-f0-9]{64}$/i.test(sigRaw)) {
    throw new functions.https.HttpsError('permission-denied', 'Assinatura do QR da comanda inválida.');
  }
  const esperadoSig = assinarCodigoComandaSelfService(
    restId,
    mesaStr,
    clienteId,
    expMillis
  ).split('.')[5];
  let valido = false;
  try {
    valido = crypto.timingSafeEqual(Buffer.from(sigRaw, 'hex'), Buffer.from(esperadoSig, 'hex'));
  } catch {
    valido = false;
  }
  if (!valido) {
    throw new functions.https.HttpsError('permission-denied', 'Assinatura do QR da comanda inválida.');
  }
  return { valido: true, restauranteId: restId, mesaStr, mesaNumero, clienteId, expMillis };
}

async function resolverNomeOperadorAuditoria(restDoc, authUid, authToken, nomeFallback) {
  const restData = restDoc.data() || {};
  if (authToken?.superadmin === true) {
    return {
      role: 'superadmin',
      nome: String(nomeFallback || authToken?.name || 'SuperAdmin').trim().slice(0, 80) || 'SuperAdmin',
    };
  }
  if (restData.ownerId === authUid) {
    return {
      role: 'owner',
      nome: String(nomeFallback || authToken?.name || 'Proprietário').trim().slice(0, 80) || 'Proprietário',
    };
  }
  const membroSnap = await restDoc.ref.collection('equipe').doc(authUid).get();
  if (membroSnap.exists) {
    const mData = membroSnap.data() || {};
    return {
      role: String(mData.role || ''),
      nome: String(mData.nome || nomeFallback || 'Atendente').trim().slice(0, 80) || 'Atendente',
    };
  }
  return {
    role: '',
    nome: String(nomeFallback || 'Atendente').trim().slice(0, 80) || 'Atendente',
  };
}

function toCentavosSeguro(valor, campo) {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) {
    throw new functions.https.HttpsError('failed-precondition', `${campo} inválido no cardápio do servidor.`);
  }
  const centavos = Math.round(valor * 100);
  if (!Number.isSafeInteger(centavos) || centavos < 0 || centavos > MAX_SUBTOTAL_CENTAVOS) {
    throw new functions.https.HttpsError('failed-precondition', `${campo} fora dos limites operacionais.`);
  }
  return centavos;
}

function gerarHashPayloadPedido(dados) {
  return crypto.createHash('sha256').update(JSON.stringify(dados)).digest('hex');
}

/**
 * Valida modificadores enviados contra a definição oficial de grupoModificadores no servidor.
 * Delega ao motor compartilhável de composição (`./composicaoEngine`).
 */
function validarModificadoresServidor(
  modificadoresCliente,
  grupoModificadoresServidor,
  opcoesGlobaisMap = null
) {
  return validarECalcularComposicaoServidor(
    modificadoresCliente,
    grupoModificadoresServidor,
    opcoesGlobaisMap,
    {
      createError: (code, msg) => new functions.https.HttpsError(code, msg),
      toCentavosSeguro,
    }
  );
}

async function carregarOpcoesGlobaisComposicaoTx(t, restRef, menuSnaps) {
  const idsGlobais = new Set();
  menuSnaps.forEach((snap) => {
    if (!snap.exists) return;
    const data = snap.data() || {};
    const grupos = Array.isArray(data.grupoModificadores) ? data.grupoModificadores : [];
    for (const g of grupos) {
      const opcoes = Array.isArray(g?.opcoes) ? g.opcoes : [];
      for (const op of opcoes) {
        if (op?.opcaoGlobalId && String(op.opcaoGlobalId).trim()) {
          idsGlobais.add(String(op.opcaoGlobalId).trim());
        }
      }
    }
  });
  if (idsGlobais.size === 0) return null;

  const globaisRefs = Array.from(idsGlobais).map((id) =>
    restRef.collection('opcoes_composicao').doc(id)
  );
  const globaisSnaps = await Promise.all(globaisRefs.map((ref) => t.get(ref)));
  const mapa = new Map();
  globaisSnaps.forEach((snap) => {
    if (snap.exists) mapa.set(snap.id, snap.data() || {});
  });
  return mapa;
}

function normalizarItensRequestPedido(itens) {
  return itens.map((it) => ({
    menuItemId: String(it.menuItemId).trim(),
    quantidade: it.quantidade,
    modificadores: Array.isArray(it.modificadores)
      ? it.modificadores.map((m) => ({
          grupo: String(m?.grupo || '').trim(),
          opcao: String(m?.opcao || '').trim(),
          ...(typeof m?.quantidade === 'number' && m.quantidade > 1
            ? { quantidade: m.quantidade }
            : {}),
        }))
      : [],
    observacoes: String(it.observacoes || '').slice(0, 250),
  }));
}

function validarEConstruirItensPedido({
  itensRequest,
  rawItensPayload,
  menuMap,
  opcoesGlobaisMap,
  restData,
  subtotalEsperadoCentavos,
  subtotalPayload,
}) {
  const especializacao = normalizarEspecializacao(restData?.especializacao);
  const itensValidados = [];
  let subtotalCentavos = 0;

  for (let idx = 0; idx < itensRequest.length; idx += 1) {
    const it = itensRequest[idx];
    const rawItem = Array.isArray(rawItensPayload) ? (rawItensPayload[idx] || {}) : {};
    const mId = it.menuItemId;
    const menuData = menuMap.get(mId);
    if (!menuData) {
      throw new functions.https.HttpsError(
        'not-found',
        `Produto "${mId}" não encontrado no cardápio deste restaurante.`
      );
    }
    if (menuData.ativo === false) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        `O produto "${menuData.nome || mId}" está indisponível no momento.`
      );
    }

    const perfilCheck = validarPerfilOperacionalParaEspecializacao(
      especializacao,
      menuData.perfilOperacional
    );
    if (!perfilCheck.valido) {
      throw new functions.https.HttpsError('failed-precondition', perfilCheck.erro);
    }

    const precoBaseCentavos = toCentavosSeguro(menuData.precoBase, 'Preço base');
    const {
      modificadoresValidados,
      somaAdicionaisCentavos,
      composicaoSnapshot,
    } = validarModificadoresServidor(
      it.modificadores,
      menuData.grupoModificadores,
      opcoesGlobaisMap
    );

    const quantidade = it.quantidade;
    const unitarioCentavos = precoBaseCentavos + somaAdicionaisCentavos;

    if (
      rawItem.precoUnitarioEsperadoCentavos !== undefined &&
      rawItem.precoUnitarioEsperadoCentavos !== null
    ) {
      if (
        !Number.isInteger(rawItem.precoUnitarioEsperadoCentavos) ||
        rawItem.precoUnitarioEsperadoCentavos !== unitarioCentavos
      ) {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'O preço unitário divergiu do cardápio oficial. Atualize os itens e tente novamente.'
        );
      }
    } else if (
      especializacao === 'acaiteria' &&
      rawItem.precoFinal !== undefined &&
      rawItem.precoFinal !== null
    ) {
      const pfNum = Number(rawItem.precoFinal);
      if (!Number.isFinite(pfNum) || Math.round(pfNum * 100) !== unitarioCentavos) {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'O preço unitário divergiu do cardápio oficial. Atualize os itens e tente novamente.'
        );
      }
    }

    const itemTotalCentavos = unitarioCentavos * quantidade;
    if (!Number.isSafeInteger(itemTotalCentavos) || itemTotalCentavos > MAX_SUBTOTAL_CENTAVOS) {
      throw new functions.https.HttpsError('failed-precondition', 'Valor do item excede o limite operacional.');
    }

    subtotalCentavos += itemTotalCentavos;
    if (!Number.isSafeInteger(subtotalCentavos) || subtotalCentavos > MAX_SUBTOTAL_CENTAVOS) {
      throw new functions.https.HttpsError('failed-precondition', 'Subtotal do pedido excede o limite operacional.');
    }

    const temComposicaoEstruturada = Boolean(
      composicaoSnapshot &&
        (composicaoSnapshot.tamanho ||
          composicaoSnapshot.base ||
          (composicaoSnapshot.incluidos && composicaoSnapshot.incluidos.length > 0) ||
          (composicaoSnapshot.adicionaisPagos && composicaoSnapshot.adicionaisPagos.length > 0) ||
          (composicaoSnapshot.outros && composicaoSnapshot.outros.length > 0))
    );

    itensValidados.push({
      menuItemId: mId,
      nome: String(menuData.nome || 'Item'),
      quantidade,
      precoBaseSnapshot: precoBaseCentavos / 100,
      precoFinal: unitarioCentavos / 100,
      perfilOperacional: perfilCheck.perfilEfetivo,
      origemPatrocinadorId: typeof menuData.origemPatrocinadorId === 'string' ? menuData.origemPatrocinadorId : null,
      tempoPreparoEstimado: menuData.tempoPreparoEstimado ?? null,
      modificadores: modificadoresValidados,
      ...(temComposicaoEstruturada ? { composicaoSnapshot } : {}),
      observacoes: it.observacoes,
    });
  }

  if (subtotalEsperadoCentavos !== undefined && subtotalEsperadoCentavos !== null) {
    if (!Number.isInteger(subtotalEsperadoCentavos) || subtotalEsperadoCentavos < 0) {
      throw new functions.https.HttpsError('invalid-argument', 'Subtotal esperado inválido.');
    }
    if (subtotalEsperadoCentavos !== subtotalCentavos) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'O preço calculado divergiu do cardápio oficial. Atualize os itens e tente novamente.'
      );
    }
  } else if (
    especializacao === 'acaiteria' &&
    subtotalPayload !== undefined &&
    subtotalPayload !== null
  ) {
    const subNum = Number(subtotalPayload);
    if (!Number.isFinite(subNum) || Math.round(subNum * 100) !== subtotalCentavos) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'O preço calculado divergiu do cardápio oficial. Atualize os itens e tente novamente.'
      );
    }
  }

  return {
    itensValidados,
    subtotalCentavos,
    subtotalServidor: subtotalCentavos / 100,
  };
}

function classificarRoteamentoItensPedido(itensValidados, especializacao) {
  const esp = normalizarEspecializacao(especializacao);
  const itensProducao = [];
  const itensEntregaDireta = [];

  for (const item of Array.isArray(itensValidados) ? itensValidados : []) {
    const ehProducao =
      item?.perfilOperacional === 'montado_especializacao' ||
      item?.perfilOperacional === 'preparo_cozinha';
    if (ehProducao) {
      itensProducao.push(item);
    } else {
      itensEntregaDireta.push(item);
    }
  }

  const requerProducao = itensProducao.length > 0;
  const temItensEntregaDireta = itensEntregaDireta.length > 0;
  let fluxoOperacional = 'entrega_direta';
  if (requerProducao) {
    if (temItensEntregaDireta) {
      fluxoOperacional = 'misto';
    } else if (esp === 'acaiteria') {
      fluxoOperacional = 'montagem';
    } else {
      fluxoOperacional = 'cozinha';
    }
  }

  return {
    itensProducao,
    itensEntregaDireta,
    requerProducao,
    temItensEntregaDireta,
    fluxoOperacional,
    tipoEstacao: requerProducao ? (esp === 'acaiteria' ? 'montagem_acai' : 'cozinha') : null,
    statusInicialPedido: requerProducao ? 'a_fazer' : 'pronto',
  };
}

function mapearItensParaTicketKds(itensProducao) {
  return itensProducao.map((i) => ({
    menuItemId: i.menuItemId,
    nome: i.nome,
    quantidade: i.quantidade,
    tempoPreparoEstimado: i.tempoPreparoEstimado,
    perfilOperacional: i.perfilOperacional,
    modificadores: i.modificadores,
    ...(i.composicaoSnapshot ? { composicaoSnapshot: i.composicaoSnapshot } : {}),
    observacoes: i.observacoes,
  }));
}

function hashQrCredencial(qrCredencial) {
  return crypto.createHash('sha256').update(String(qrCredencial || '')).digest('hex');
}

async function executarValidarCriacaoMesaPlano(firestoreDb, restId, mesaRef) {
  const restSnap = await firestoreDb.doc(`restaurantes/${restId}`).get();
  if (!restSnap.exists) {
    await mesaRef.delete();
    return false;
  }
  try {
    // Também valida o número da mesa: o trigger é a última barreira contra
    // gravações diretas no Firestore que tentem exceder a capacidade contratada.
    const mesa = normalizarMesaIdentificador(mesaRef.id);
    validarLimiteMesaLicenciado(restSnap.data() || {}, mesa.numero);
    return true;
  } catch (error) {
    if (error?.code === 'failed-precondition' || error?.code === 'invalid-argument') {
      await mesaRef.delete();
      return false;
    }
    throw error;
  }
}

async function executarExpirarAvaliacoesComerciais(firestoreDb, agora = new Date()) {
  const agoraMs = agora.getTime();
  const agoraIso = agora.toISOString();
  const snapshot = await firestoreDb.collection('restaurantes')
    .where('trialStatus', '==', 'ativo')
    .get();
  if (snapshot.empty) return { avaliadas: 0, expiradas: 0, bloqueadas: 0 };

  let batch = firestoreDb.batch();
  let writesInBatch = 0;
  let expiradas = 0;
  let bloqueadas = 0;

  for (const doc of snapshot.docs) {
    const restData = doc.data() || {};
    const fimTrial = millisDataAtivacao(restData.trialFimEm);
    if (fimTrial === null || fimTrial > agoraMs) continue;

    const assinatura = restData.assinatura || {};
    const planoId = String(assinatura.planoId || '').toLowerCase();
    const assinaturaVigente = assinaturaComercialVigente(assinatura, agoraMs);
    const assinaturaProVigente = assinaturaVigente &&
      (planoId.includes('pro') || planoId.includes('enterprise') || planoId.includes('patrocinado'));

    const fimPatrocinio = millisDataAtivacao(restData.patrocinio?.dataExpiracao);
    const patrocinioVigente = restData.patrocinio?.ativo === true &&
      (fimPatrocinio === null || fimPatrocinio > agoraMs);
    const patrocinioConcedePro = patrocinioVigente && restData.planoAdminOverride !== 'essencial';
    const overrideAdminVigente = ['pro', 'free', 'enterprise'].includes(restData.planoAdminOverride);
    const enterpriseLegado = restData.plano === 'enterprise' || restData.licenca?.plano === 'enterprise';
    const manterOperacao = assinaturaProVigente || patrocinioConcedePro || overrideAdminVigente || enterpriseLegado;

    const atualizacao = {
      trialStatus: 'expirado',
      trialExpiradoEm: agoraIso,
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    };
    if (!manterOperacao) {
      atualizacao.maxMesas = 0;
      bloqueadas++;
    } else if (patrocinioConcedePro && !assinaturaProVigente && !overrideAdminVigente) {
      atualizacao.maxMesas = Math.max(20, Number(restData.maxMesas) || 0);
    }
    batch.update(doc.ref, atualizacao);
    writesInBatch++;
    expiradas++;
    if (writesInBatch === 450) {
      await batch.commit();
      batch = firestoreDb.batch();
      writesInBatch = 0;
    }
  }

  if (writesInBatch > 0) await batch.commit();
  return { avaliadas: snapshot.size, expiradas, bloqueadas };
}

function validarAcessoOperacionalPlano(restData) {
  const agoraMs = Date.now();
  const assinatura = restData?.assinatura || {};
  const assinaturaVigente = assinaturaComercialVigente(assinatura, agoraMs);
  const planoOverride = restData?.planoAdminOverride;
  const planoId = String(assinatura.planoId || '').toLowerCase();
  const assinaturaProVigente = assinaturaVigente && (planoId.includes('pro') || planoId.includes('enterprise') || planoId.includes('patrocinado'));
  const fimPatrocinio = millisDataAtivacao(restData?.patrocinio?.dataExpiracao);
  const patrocinioVigente = restData?.patrocinio?.ativo === true && (fimPatrocinio === null || fimPatrocinio > agoraMs);
  if (planoOverride === 'essencial' || (!planoOverride && !assinaturaProVigente && !patrocinioVigente && (planoId.includes('essencial') || restData?.plano === 'essencial'))) {
    throw new functions.https.HttpsError('failed-precondition', 'O Plano Essencial permite somente a gestão do cardápio digital; a operação de mesas, pedidos, cozinha e garçom exige o Pro.');
  }
  if (!planoOverride && assinatura.planoId && !assinaturaVigente && !patrocinioVigente) {
    throw new functions.https.HttpsError('failed-precondition', 'Sua assinatura pré-paga expirou. Contrate novamente Essencial ou Pro para continuar.');
  }
  if (planoOverride === 'pro' || planoOverride === 'free' || planoOverride === 'enterprise') return;
  const trialRegistrado = restData?.trialFimEm !== undefined && restData?.trialFimEm !== null;
  if (trialRegistrado) {
    const fimTrial = millisDataAtivacao(restData.trialFimEm);
    if (fimTrial === null) throw new functions.https.HttpsError('failed-precondition', 'A validade da avaliação está inconsistente. Entre em contato com o suporte.');
    if (agoraMs >= fimTrial && !assinaturaProVigente && !patrocinioVigente) {
      throw new functions.https.HttpsError('failed-precondition', 'Seu período de avaliação terminou. Escolha Essencial ou Pro para continuar utilizando os recursos operacionais.');
    }
  }
}

async function verificarPermissaoOperacionalRestaurante(
  firestoreDb,
  restDoc,
  authUid,
  authToken,
  rolesPermitidos = ['owner', 'admin', 'garcom', 'cozinha']
) {
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }
  const restData = restDoc.data() || {};
  if (authToken?.superadmin !== true) validarAcessoOperacionalPlano(restData);
  if (authToken?.superadmin === true || restData.ownerId === authUid) {
    return true;
  }

  // Sempre valida vínculo e estado ativo no documento da equipe no backend (revogação imediata)
  const membroSnap = await restDoc.ref.collection('equipe').doc(authUid).get();
  if (membroSnap.exists) {
    const mData = membroSnap.data() || {};
    const roleEquipe = String(mData.role || '');
    if (mData.ativo === true && rolesPermitidos.includes(roleEquipe)) {
      return true;
    }
    throw new functions.https.HttpsError(
      'permission-denied',
      'Colaborador inativo ou sem permissão para esta operação.'
    );
  }

  throw new functions.https.HttpsError(
    'permission-denied',
    'Usuário sem vínculo operacional autorizado neste estabelecimento.'
  );
}

function normalizarIdDocumentoOperacional(id, campo = 'Identificador') {
  const valor = String(id ?? '').trim();
  if (!valor || valor.length > 128 || valor.includes('/')) {
    throw new functions.https.HttpsError('invalid-argument', `${campo} inválido.`);
  }
  return valor;
}

function normalizarMesaIdentificador(mesa) {
  const original = String(mesa ?? '').trim();
  if (!/^\d{1,5}$/.test(original)) {
    throw new functions.https.HttpsError('invalid-argument', 'Número de mesa inválido.');
  }
  const numero = Number(original);
  if (!Number.isSafeInteger(numero) || numero < 1 || numero > 99999) {
    throw new functions.https.HttpsError('invalid-argument', 'Número de mesa inválido.');
  }
  return { mesaId: String(numero), numero, original };
}

function validarLimiteMesaLicenciado(restData, numeroMesa) {
  const agoraMs=Date.now(), assinatura=restData?.assinatura||{}, planoId=String(assinatura.planoId||'').toLowerCase();
  const assinaturaVigente = assinaturaComercialVigente(assinatura, agoraMs);
  const fimPatrocinio=millisDataAtivacao(restData?.patrocinio?.dataExpiracao);
  const patrocinioVigente=restData?.patrocinio?.ativo===true&&(fimPatrocinio===null||fimPatrocinio>agoraMs);
  const fimTrial=millisDataAtivacao(restData?.trialFimEm), trialRegistrado=restData?.trialFimEm!==undefined&&restData?.trialFimEm!==null;
  const trialVigente=fimTrial!==null&&agoraMs<fimTrial;
  if(trialRegistrado&&fimTrial===null)throw new functions.https.HttpsError('failed-precondition','A validade da avaliação está inconsistente. Entre em contato com o suporte.');
  const planoOverride=restData?.planoAdminOverride;
  const assinaturaProVigente=assinaturaVigente&&(planoId.includes('pro')||planoId.includes('enterprise')||planoId.includes('patrocinado'));
  if(planoOverride==='essencial'||(!planoOverride&&!assinaturaProVigente&&!patrocinioVigente&&(planoId.includes('essencial')||restData?.plano==='essencial')))throw new functions.https.HttpsError('failed-precondition','O Plano Essencial inclui somente o cardápio digital. Contrate o Pro para habilitar mesas e pedidos.');
  if(!planoOverride&&assinatura.planoId&&!assinaturaVigente&&!patrocinioVigente)throw new functions.https.HttpsError('failed-precondition','Sua assinatura pré-paga expirou. Contrate novamente Essencial ou Pro para continuar.');
  if(!['pro','free','enterprise'].includes(planoOverride)&&trialRegistrado&&!trialVigente&&!assinaturaProVigente&&!patrocinioVigente)throw new functions.https.HttpsError('failed-precondition','Seu período de avaliação terminou. Escolha Essencial ou Pro para continuar utilizando os recursos operacionais.');
  const limiteInformado=planoOverride==='pro'?20:planoOverride==='free'?Number(restData?.maxMesas??5):planoOverride==='enterprise'?Number(restData?.maxMesas??999):(patrocinioVigente&&!assinaturaProVigente?Math.max(20,Number(restData?.maxMesas)||0):trialVigente&&!assinaturaProVigente&&!patrocinioVigente?20:restData?.maxMesas??restData?.licenca?.limites?.maxMesas??restData?.licenca?.maxMesas);
  const limiteBase = Number(limiteInformado);
  const extras = Math.max(0, Math.floor(Number(restData?.mesasExtrasContratadas ?? restData?.licenca?.mesasExtrasContratadas ?? 0) || 0));
  const limite = limiteBase + extras;
  if (!Number.isSafeInteger(limite) || limite < 1) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Limite de mesas da licença ausente ou inválido. Regularize a licença antes de operar mesas.'
    );
  }
  if (!Number.isSafeInteger(numeroMesa) || numeroMesa < 1 || numeroMesa > limite) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Mesa fora da capacidade licenciada do estabelecimento.'
    );
  }
  return limite;
}

/**
 * Gera ou rotaciona a credencial secreta de QR Code de uma mesa física.
 * Armazena apenas o hash SHA-256 no Firestore (qrCredencialHash) e entrega a credencial
 * em texto claro exclusivamente no ato da geração ou reemissão explícita (rotacionar: true).
 */
async function executarGarantirCredencialMesa(firestoreDb, authUid, authToken, payload) {
  const { restauranteId, mesa, rotacionar } = payload || {};
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }
  if (!restauranteId || mesa === undefined || mesa === null || String(mesa).trim() === '') {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId e mesa são obrigatórios.');
  }

  let restDoc = await firestoreDb.collection('restaurantes').doc(String(restauranteId)).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', String(restauranteId)).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }

  await verificarPermissaoOperacionalRestaurante(
    firestoreDb,
    restDoc,
    authUid,
    authToken,
    ['owner', 'admin']
  );

  const restData = restDoc.data() || {};
  const { mesaId: mesaStr } = normalizarMesaIdentificador(mesa);
  const numMesaParsed = Number(mesaStr);
  if (!Number.isInteger(numMesaParsed) || numMesaParsed < 1) {
    throw new functions.https.HttpsError('invalid-argument', 'Número de mesa inválido.');
  }
  validarLimiteMesaLicenciado(restData, numMesaParsed);

  const mesaRef = restDoc.ref.collection('mesas').doc(mesaStr);
  let respostaCredencial = null;

  await firestoreDb.runTransaction(async (t) => {
    const mesaSnap = await t.get(mesaRef);
    const mData = mesaSnap.exists ? mesaSnap.data() || {} : {};
    if (mesaSnap.exists && (
      mData.ativa === false
      || mData.statusEstrutural === 'inativa'
      || mData.statusEstrutural === 'bloqueada'
    )) {
      throw new functions.https.HttpsError('failed-precondition', 'Ative e libere a mesa antes de emitir ou rotacionar seu QR Code.');
    }

    if (!rotacionar && typeof mData.qrCredencialHash === 'string' && mData.qrCredencialHash.length === 64) {
      respostaCredencial = {
        sucesso: true,
        jaConfigurada: true,
        restauranteId: restDoc.id,
        slug: String(restData.slug || restDoc.id),
        mesa: numMesaParsed,
        qrVersao: Number(mData.qrVersao) || 1,
      };
      return;
    }

    const novaCredencial = crypto.randomBytes(24).toString('hex');
    const credencialHash = hashQrCredencial(novaCredencial);
    const versaoAtual = Number(mData.qrVersao) || 1;
    const novaVersao = mesaSnap.exists && (mData.qrCredencialHash || mData.qrVersao) ? versaoAtual + 1 : 1;
    const agoraServer = admin.firestore.FieldValue.serverTimestamp();
    const payloadUpdate = mesaSnap.exists
      ? {
          qrCredencialHash: credencialHash,
          qrVersao: novaVersao,
          qrCredencial: admin.firestore.FieldValue.delete(),
          atualizadoEm: agoraServer,
        }
      : {
          numero: numMesaParsed,
          ativa: true,
          statusEstrutural: 'livre',
          modoAtendimento: 'livre',
          qrCredencialHash: credencialHash,
          qrVersao: novaVersao,
          criadoEm: agoraServer,
          atualizadoEm: agoraServer,
        };
    t.set(mesaRef, payloadUpdate, { merge: true });

    respostaCredencial = {
      sucesso: true,
      jaConfigurada: false,
      restauranteId: restDoc.id,
      slug: String(restData.slug || restDoc.id),
      mesa: numMesaParsed,
      qrVersao: novaVersao,
      qrCredencial: novaCredencial,
    };
  });

  return respostaCredencial;
}

/**
 * Emite token HMAC de sessão vinculado a (restauranteId, mesa, authUid),
 * exigindo existência real da mesa e validação da credencial física do QR Code.
 */
async function executarEmissaoSessaoMesa(firestoreDb, authUid, payload) {
  const { restauranteId, mesa, qrCredencial } = payload || {};
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária para iniciar sessão na mesa.');
  }
  if (!restauranteId || mesa === undefined || mesa === null || String(mesa).trim() === '') {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId e mesa são obrigatórios.');
  }
  if (typeof qrCredencial !== 'string' || qrCredencial.trim().length < 16) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Credencial do QR Code da mesa ausente ou inválida. Escaneie o QR Code físico da mesa.'
    );
  }

  let restDoc = await firestoreDb.collection('restaurantes').doc(String(restauranteId)).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', String(restauranteId)).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }

  const restData = restDoc.data() || {};
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError('failed-precondition', 'Este estabelecimento está suspenso no momento.');
  }

  const { mesaId: mesaStr } = normalizarMesaIdentificador(mesa);
  const numMesaParsed = Number(mesaStr);
  if (!Number.isInteger(numMesaParsed) || numMesaParsed < 1) {
    throw new functions.https.HttpsError('invalid-argument', 'Número de mesa inválido.');
  }
  validarLimiteMesaLicenciado(restData, numMesaParsed);

  const mesaSnap = await restDoc.ref.collection('mesas').doc(mesaStr).get();
  if (!mesaSnap.exists) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Mesa não cadastrada ou não habilitada para atendimento.'
    );
  }

  const mData = mesaSnap.data() || {};
  if (mData.ativa !== true || mData.statusEstrutural === 'inativa' || mData.statusEstrutural === 'bloqueada') {
    throw new functions.https.HttpsError('failed-precondition', 'Esta mesa está inativa ou bloqueada e não está disponível para atendimento.');
  }

  const hashRecebido = hashQrCredencial(qrCredencial.trim());
  if (typeof mData.qrCredencialHash !== 'string' || !compararSegredoConstante(hashRecebido, mData.qrCredencialHash)) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Credencial do QR Code inválida para esta mesa. Escaneie o QR Code físico novamente.'
    );
  }

  const expMillis = Date.now() + MESA_SESSION_TTL_MS;
  const qrVersaoAtual = Number(mData.qrVersao) || 1;
  const mesaToken = assinarMesaToken(restDoc.id, mesaStr, authUid, expMillis, qrVersaoAtual);
  return {
    sucesso: true,
    restauranteId: restDoc.id,
    mesa: numMesaParsed,
    mesaToken,
    expiraEm: expMillis,
  };
}

/**
 * Cria pedido do cliente e ticket KDS de forma atômica, validada financeiramente no servidor e idempotente.
 * Garante que clientes comuns não escrevam diretamente em /kds_tickets (bloqueado nas Firestore Rules).
 */
async function executarCriacaoPedidoCliente(firestoreDb, authUid, payload) {
  const {
    restauranteId,
    slug,
    pedidoId,
    mesa,
    mesaToken,
    nomeCliente,
    itens,
  } = payload || {};

  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária para enviar pedidos.');
  }

  if (!restauranteId || !pedidoId || mesa === undefined || mesa === null || String(mesa).trim() === '') {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId, pedidoId e mesa são obrigatórios.');
  }

  const pedidoIdLimpo = String(pedidoId).trim();
  if (!PEDIDO_ID_REGEX.test(pedidoIdLimpo)) {
    throw new functions.https.HttpsError('invalid-argument', 'Formato de pedidoId inválido.');
  }

  const nomeLimpo = String(nomeCliente || '').trim();
  if (!nomeLimpo || nomeLimpo.length > 80) {
    throw new functions.https.HttpsError('invalid-argument', 'Informe um nome válido para identificar a comanda.');
  }

  if (!Array.isArray(itens) || itens.length === 0 || itens.length > 50) {
    throw new functions.https.HttpsError('invalid-argument', 'O pedido deve conter entre 1 e 50 itens.');
  }

  for (const it of itens) {
    const mId = String(it?.menuItemId || '').trim();
    const qtd = it?.quantidade;
    if (!mId || mId.includes('/')) {
      throw new functions.https.HttpsError('invalid-argument', 'Item do cardápio inválido.');
    }
    if (typeof qtd !== 'number' || !Number.isInteger(qtd) || qtd < 1 || qtd > 99) {
      throw new functions.https.HttpsError('invalid-argument', 'Quantidade de item inválida (permitido: inteiro de 1 a 99).');
    }
  }

  let restDoc = await firestoreDb.collection('restaurantes').doc(String(restauranteId)).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', String(restauranteId)).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }

  const restData = restDoc.data() || {};
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError('failed-precondition', 'Este estabelecimento está suspenso no momento.');
  }

  const realRestauranteId = restDoc.id;
  const realSlug = String(restData.slug || realRestauranteId);
  if (slug && String(slug).trim() !== realSlug && String(slug).trim() !== realRestauranteId) {
    throw new functions.https.HttpsError('invalid-argument', 'Identificador slug incompatível com o restaurante.');
  }

  const { mesaId: mesaStr } = normalizarMesaIdentificador(mesa);
  const numMesaParsed = Number(mesaStr);
  if (!Number.isInteger(numMesaParsed) || numMesaParsed < 1) {
    throw new functions.https.HttpsError('invalid-argument', 'Número de mesa inválido.');
  }
  validarLimiteMesaLicenciado(restData, numMesaParsed);
  const mesaNumero = numMesaParsed;

  // Valida prova criptográfica de sessão vinculada ao restaurante, mesa e authUid
  if (!verificarMesaToken(mesaToken, realRestauranteId, mesaStr, authUid)) {
    throw new functions.https.HttpsError(
      'permission-denied',
      'Sessão da mesa inválida ou expirada. Escaneie o QR Code da mesa novamente.'
    );
  }

  const mesaRef = restDoc.ref.collection('mesas').doc(mesaStr);
  const comandaRef = mesaRef.collection('comandas_abertas').doc(authUid);
  const pedidoRef = comandaRef.collection('pedidos').doc(pedidoIdLimpo);
  const kdsRef = restDoc.ref.collection('kds_tickets').doc(pedidoIdLimpo);
  const idempRef = restDoc.ref.collection('_pedido_idempotency').doc(pedidoIdLimpo);

  // Hash da intenção original do cliente (independente de alterações futuras no cardápio)
  const itensNormalizadosRequest = normalizarItensRequestPedido(itens);

  const requestHash = gerarHashPayloadPedido({
    restauranteId: realRestauranteId,
    mesa: mesaStr,
    clienteId: authUid,
    nomeCliente: nomeLimpo,
    itens: itensNormalizadosRequest,
  });

  const uniqueMenuIds = Array.from(new Set(itensNormalizadosRequest.map((it) => it.menuItemId)));
  const menuRefs = uniqueMenuIds.map((mId) => restDoc.ref.collection('cardapio').doc(mId));

  let resultadoTx = null;

  await firestoreDb.runTransaction(async (t) => {
    // Todas as leituras acontecem antes de qualquer escrita (isolamento serializable)
    const [mesaSnap, comandaSnap, pedidoSnap, kdsSnap, idempSnap, ...menuSnaps] = await Promise.all([
      t.get(mesaRef),
      t.get(comandaRef),
      t.get(pedidoRef),
      t.get(kdsRef),
      t.get(idempRef),
      ...menuRefs.map((ref) => t.get(ref)),
    ]);

    const opcoesGlobaisMap = await carregarOpcoesGlobaisComposicaoTx(t, restDoc.ref, menuSnaps);

    // 1. Verifica idempotência pela intenção original ANTES de validar cardápio atual
    //    (permite retorno idempotente após timeout mesmo se preço/disponibilidade mudar depois)
    if (idempSnap.exists) {
      const idempData = idempSnap.data() || {};
      const mesmoContexto =
        idempData.restauranteId === realRestauranteId &&
        String(idempData.mesa) === mesaStr &&
        idempData.clienteId === authUid;

      if (!mesmoContexto || idempData.requestHash !== requestHash) {
        throw new functions.https.HttpsError(
          'already-exists',
          'Este identificador de pedido já foi utilizado com outro conteúdo ou mesa.'
        );
      }

      const requerProducaoIdemp = idempData.requerProducao !== false;
      if (!pedidoSnap.exists || (requerProducaoIdemp && !kdsSnap.exists)) {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'Inconsistência detectada entre pedido e ticket KDS para este pedidoId.'
        );
      }

      resultadoTx = {
        sucesso: true,
        idempotente: true,
        pedidoId: pedidoIdLimpo,
        kdsTicketId: requerProducaoIdemp ? pedidoIdLimpo : null,
        pedidoRefPath: pedidoRef.path,
        subtotal: idempData.subtotal,
        requerProducao: requerProducaoIdemp,
        fluxoOperacional: idempData.fluxoOperacional || (requerProducaoIdemp ? 'cozinha' : 'entrega_direta'),
      };
      return;
    }

    // 2. Valida estado estrutural da mesa e vinculação à versão atual da credencial QR
    if (!mesaSnap.exists) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Mesa não cadastrada ou não habilitada para atendimento.'
      );
    }
    const mData = mesaSnap.data() || {};
    if (!verificarMesaToken(mesaToken, realRestauranteId, mesaStr, authUid, Number(mData.qrVersao) || 1)) {
      throw new functions.https.HttpsError(
        'permission-denied',
        'Sessão da mesa revogada ou expirada. Escaneie o QR Code atualizado da mesa.'
      );
    }
    if (mData.ativa !== true || mData.statusEstrutural === 'inativa') {
      throw new functions.https.HttpsError('failed-precondition', 'Esta mesa está inativa ou não foi habilitada para atendimento.');
    }
    if (mData.statusEstrutural === 'bloqueada') {
      throw new functions.https.HttpsError('failed-precondition', 'Esta mesa está bloqueada para atendimento.');
    }
    if (mData.statusEstrutural === 'reservada' && !comandaSnap.exists) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Esta mesa está reservada. Solicite liberação ao garçom.'
      );
    }

    // 3. Valida existência e disponibilidade dos itens e calcula preços em centavos inteiros no servidor
    const menuMap = new Map();
    menuSnaps.forEach((snap) => {
      if (snap.exists) {
        menuMap.set(snap.id, snap.data() || {});
      }
    });

    const { itensValidados, subtotalCentavos, subtotalServidor } = validarEConstruirItensPedido({
      itensRequest: itensNormalizadosRequest,
      rawItensPayload: itens,
      menuMap,
      opcoesGlobaisMap,
      restData,
      subtotalEsperadoCentavos: payload?.subtotalEsperadoCentavos,
      subtotalPayload: payload?.subtotal,
    });
    const roteamento = classificarRoteamentoItensPedido(itensValidados, restData.especializacao);

    // 4. Calcula hash canônico dos dados validados e gravados pelo servidor
    const payloadHash = gerarHashPayloadPedido({
      restauranteId: realRestauranteId,
      mesa: mesaStr,
      clienteId: authUid,
      nomeCliente: nomeLimpo,
      itens: itensValidados.map((i) => ({
        menuItemId: i.menuItemId,
        quantidade: i.quantidade,
        precoFinal: i.precoFinal,
        modificadores: i.modificadores,
        observacoes: i.observacoes,
      })),
    });

    // Se kds_ticket já existe sem registro de idempotência compatível (ex: colisão em outra mesa/cliente)
    if (kdsSnap.exists) {
      const kdsData = kdsSnap.data() || {};
      const mesmoDono = kdsData.clienteId === authUid && String(kdsData.mesa) === mesaStr;
      if (mesmoDono && pedidoSnap.exists && (kdsData.requestHash === requestHash || kdsData.payloadHash === payloadHash)) {
        resultadoTx = {
          sucesso: true,
          idempotente: true,
          pedidoId: pedidoIdLimpo,
          kdsTicketId: pedidoIdLimpo,
          pedidoRefPath: pedidoRef.path,
          subtotal: subtotalServidor,
        };
        return;
      }
      throw new functions.https.HttpsError(
        'already-exists',
        'Conflito de identificador: este pedidoId já está vinculado a outro ticket.'
      );
    }

    if (pedidoSnap.exists) {
      throw new functions.https.HttpsError(
        'already-exists',
        'Pedido já existente sem ticket KDS correspondente.'
      );
    }

    // 5. Valida estado da comanda (somente estados abertos recebem novos pedidos;
    // comandas arquivadas/encerradas/kill de visitas anteriores são reabertas como nova visita)
    let pedidosLegadosParaLimpar = [];
    const comandaAtual = comandaSnap.exists ? (comandaSnap.data() || {}) : {};
    const ehReaberturaEncerrada =
      comandaSnap.exists &&
      (comandaAtual.arquivada === true ||
        comandaAtual.status === 'arquivada' ||
        comandaAtual.status === 'encerrada' ||
        comandaAtual.status === 'kill');

    if (comandaSnap.exists) {
      if (!ehReaberturaEncerrada && !STATUS_COMANDA_PERMITIDOS.has(comandaAtual.status)) {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'Esta comanda já solicitou fechamento ou foi encerrada no caixa.'
        );
      }
      if (!ehReaberturaEncerrada && comandaAtual.restauranteId && comandaAtual.restauranteId !== realRestauranteId) {
        throw new functions.https.HttpsError('permission-denied', 'Comanda pertence a outro restaurante.');
      }
      if (ehReaberturaEncerrada) {
        const pedidosLegadosSnap = await t.get(comandaRef.collection('pedidos'));
        pedidosLegadosParaLimpar = pedidosLegadosSnap.docs;
        if (pedidosLegadosParaLimpar.length + 5 > MAX_ESCRITAS_POR_TRANSACAO) {
          throw new functions.https.HttpsError(
            'failed-precondition',
            'Histórico residual da comanda excede o limite operacional de reabertura.'
          );
        }
      }
    }

    // 6. Gravação atômica (limpeza de visita anterior se aplicável + comanda + pedido + kds_ticket + idempotência)
    const agoraServer = admin.firestore.FieldValue.serverTimestamp();
    const subtotalAtualCentavos = !comandaSnap.exists || ehReaberturaEncerrada
      ? 0
      : Math.round((Number(comandaAtual.subtotal) || 0) * 100);
    const dadosComanda = {
      id: authUid,
      restauranteId: realRestauranteId,
      slug: realSlug,
      nomeCliente: nomeLimpo,
      mesa: mesaNumero,
      numeroMesa: mesaNumero,
      subtotal: (subtotalAtualCentavos + subtotalCentavos) / 100,
      arquivada: false,
      atualizadoEm: agoraServer,
      status: !comandaSnap.exists || ehReaberturaEncerrada ? 'aguardando_pratos' : comandaAtual.status,
    };
    if (!comandaSnap.exists || ehReaberturaEncerrada) {
      dadosComanda.criadoEm = agoraServer;
    }

    pedidosLegadosParaLimpar.forEach((oldDoc) => {
      t.delete(oldDoc.ref);
    });

    if (ehReaberturaEncerrada) {
      t.set(comandaRef, dadosComanda);
    } else {
      t.set(comandaRef, dadosComanda, { merge: true });
    }

    t.set(pedidoRef, {
      id: pedidoIdLimpo,
      restauranteId: realRestauranteId,
      slug: realSlug,
      clienteId: authUid,
      nomeCliente: nomeLimpo,
      mesa: mesaNumero,
      numeroMesa: mesaNumero,
      itens: itensValidados,
      subtotal: subtotalServidor,
      origem: 'cliente_menu',
      requerProducao: roteamento.requerProducao,
      temItensEntregaDireta: roteamento.temItensEntregaDireta,
      fluxoOperacional: roteamento.fluxoOperacional,
      ...(roteamento.tipoEstacao ? { tipoEstacao: roteamento.tipoEstacao } : {}),
      requestHash,
      payloadHash,
      status: roteamento.statusInicialPedido,
      criadoEm: agoraServer,
    });

    if (roteamento.requerProducao) {
      t.set(kdsRef, {
        id: pedidoIdLimpo,
        restauranteId: realRestauranteId,
        mesa: mesaNumero,
        numeroMesa: mesaNumero,
        clienteId: authUid,
        nomeCliente: nomeLimpo,
        status: 'a_fazer',
        tipoEstacao: roteamento.tipoEstacao,
        temItensEntregaDireta: roteamento.temItensEntregaDireta,
        ...(roteamento.temItensEntregaDireta
          ? {
              itensEntregaDireta: roteamento.itensEntregaDireta.map((i) => ({
                menuItemId: i.menuItemId,
                nome: i.nome,
                quantidade: i.quantidade,
              })),
            }
          : {}),
        pedidoRefPath: pedidoRef.path,
        requestHash,
        payloadHash,
        itens: mapearItensParaTicketKds(roteamento.itensProducao),
        criadoEm: agoraServer,
      });
    }

    t.set(idempRef, {
      pedidoId: pedidoIdLimpo,
      restauranteId: realRestauranteId,
      mesa: mesaStr,
      clienteId: authUid,
      requestHash,
      payloadHash,
      subtotal: subtotalServidor,
      requerProducao: roteamento.requerProducao,
      fluxoOperacional: roteamento.fluxoOperacional,
      kdsTicketId: roteamento.requerProducao ? pedidoIdLimpo : null,
      pedidoRefPath: pedidoRef.path,
      criadoEm: agoraServer,
    });

    resultadoTx = {
      sucesso: true,
      idempotente: false,
      pedidoId: pedidoIdLimpo,
      kdsTicketId: roteamento.requerProducao ? pedidoIdLimpo : null,
      pedidoRefPath: pedidoRef.path,
      subtotal: subtotalServidor,
      requerProducao: roteamento.requerProducao,
      fluxoOperacional: roteamento.fluxoOperacional,
    };
  });

  return resultadoTx;
}

/**
 * Lança pedido operacional de garçom/dono de forma transacional, idempotente e validada por permissão real.
 * Impede duplicação de subtotal em reenvios offline e bloqueia uso por usuários não autorizados.
 */
async function executarLancamentoPedidoGarcom(firestoreDb, authUid, authToken, payload) {
  const {
    restauranteId,
    slug,
    pedidoId,
    mesa,
    clienteId,
    nomeCliente,
    itens,
  } = payload || {};

  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }

  if (!restauranteId || !pedidoId || mesa === undefined || mesa === null || String(mesa).trim() === '') {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId, pedidoId e mesa são obrigatórios.');
  }

  const pedidoIdLimpo = String(pedidoId).trim();
  if (!PEDIDO_ID_REGEX.test(pedidoIdLimpo)) {
    throw new functions.https.HttpsError('invalid-argument', 'Formato de pedidoId inválido.');
  }

  const clienteIdLimpo = normalizarIdDocumentoOperacional(clienteId, 'Identificador da comanda');

  const nomeLimpo = String(nomeCliente || '').trim() || 'Mesa (Geral)';
  if (!Array.isArray(itens) || itens.length === 0 || itens.length > 50) {
    throw new functions.https.HttpsError('invalid-argument', 'O pedido deve conter entre 1 e 50 itens.');
  }

  for (const it of itens) {
    const mId = String(it?.menuItemId || '').trim();
    const qtd = it?.quantidade;
    if (!mId || mId.includes('/')) {
      throw new functions.https.HttpsError('invalid-argument', 'Item do cardápio inválido.');
    }
    if (typeof qtd !== 'number' || !Number.isInteger(qtd) || qtd < 1 || qtd > 99) {
      throw new functions.https.HttpsError('invalid-argument', 'Quantidade de item inválida.');
    }
  }

  let restDoc = await firestoreDb.collection('restaurantes').doc(String(restauranteId)).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', String(restauranteId)).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }

  // Valida no backend que o usuário é realmente colaborador/dono autorizado a lançar pedidos (não confia no IndexedDB)
  await verificarPermissaoOperacionalRestaurante(
    firestoreDb,
    restDoc,
    authUid,
    authToken,
    ['owner', 'admin', 'garcom']
  );

  const restData = restDoc.data() || {};
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError('failed-precondition', 'Estabelecimento suspenso; novos pedidos estão bloqueados.');
  }
  const realRestauranteId = restDoc.id;
  const realSlug = String(restData.slug || realRestauranteId);
  if (slug && String(slug).trim() !== realSlug && String(slug).trim() !== realRestauranteId) {
    throw new functions.https.HttpsError('invalid-argument', 'Identificador slug incompatível com o restaurante.');
  }

  const { mesaId: mesaStr } = normalizarMesaIdentificador(mesa);
  const numMesaParsed = Number(mesaStr);
  if (!Number.isInteger(numMesaParsed) || numMesaParsed < 1) {
    throw new functions.https.HttpsError('invalid-argument', 'Número de mesa inválido.');
  }
  validarLimiteMesaLicenciado(restData, numMesaParsed);
  const mesaNumero = numMesaParsed;

  const mesaRef = restDoc.ref.collection('mesas').doc(mesaStr);
  const comandaRef = mesaRef.collection('comandas_abertas').doc(clienteIdLimpo);
  const pedidoRef = comandaRef.collection('pedidos').doc(pedidoIdLimpo);
  const kdsRef = restDoc.ref.collection('kds_tickets').doc(pedidoIdLimpo);
  const idempRef = restDoc.ref.collection('_pedido_idempotency').doc(pedidoIdLimpo);

  const itensNormalizadosRequest = normalizarItensRequestPedido(itens);

  const requestHash = gerarHashPayloadPedido({
    origem: 'garcom',
    restauranteId: realRestauranteId,
    mesa: mesaStr,
    clienteId: clienteIdLimpo,
    nomeCliente: nomeLimpo,
    itens: itensNormalizadosRequest,
  });

  const uniqueMenuIds = Array.from(new Set(itensNormalizadosRequest.map((it) => it.menuItemId)));
  const menuRefs = uniqueMenuIds.map((mId) => restDoc.ref.collection('cardapio').doc(mId));

  let resultadoTx = null;

  await firestoreDb.runTransaction(async (t) => {
    const [mesaSnap, comandaSnap, pedidoSnap, kdsSnap, idempSnap, ...menuSnaps] = await Promise.all([
      t.get(mesaRef),
      t.get(comandaRef),
      t.get(pedidoRef),
      t.get(kdsRef),
      t.get(idempRef),
      ...menuRefs.map((ref) => t.get(ref)),
    ]);

    const opcoesGlobaisMap = await carregarOpcoesGlobaisComposicaoTx(t, restDoc.ref, menuSnaps);

    if (idempSnap.exists) {
      const idempData = idempSnap.data() || {};
      const mesmoContexto =
        idempData.restauranteId === realRestauranteId &&
        String(idempData.mesa) === mesaStr &&
        idempData.clienteId === clienteIdLimpo;

      if (!mesmoContexto || idempData.requestHash !== requestHash) {
        throw new functions.https.HttpsError(
          'already-exists',
          'Este identificador de pedido já foi utilizado com outro conteúdo ou mesa.'
        );
      }

      const requerProducaoIdemp = idempData.requerProducao !== false;
      resultadoTx = {
        sucesso: true,
        idempotente: true,
        pedidoId: pedidoIdLimpo,
        kdsTicketId: requerProducaoIdemp ? pedidoIdLimpo : null,
        subtotal: idempData.subtotal,
        requerProducao: requerProducaoIdemp,
        fluxoOperacional: idempData.fluxoOperacional || (requerProducaoIdemp ? 'cozinha' : 'entrega_direta'),
      };
      return;
    }

    if (kdsSnap.exists || pedidoSnap.exists) {
      throw new functions.https.HttpsError(
        'already-exists',
        'Conflito de identificador: este pedidoId já está vinculado a outro registro.'
      );
    }

    if (!mesaSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Mesa não cadastrada neste restaurante.');
    }
    const mesaData = mesaSnap.data() || {};
    if (mesaData.ativa !== true ||
        ['inativa', 'bloqueada', 'reservada'].includes(mesaData.statusEstrutural)) {
      throw new functions.https.HttpsError('failed-precondition', 'Mesa inexistente, inativa, reservada ou bloqueada para atendimento.');
    }

    const cDataExistente = comandaSnap.exists ? (comandaSnap.data() || {}) : {};
    const ehVisitaAnteriorEncerrada =
      comandaSnap.exists &&
      (cDataExistente.arquivada === true ||
        cDataExistente.status === 'arquivada' ||
        cDataExistente.status === 'encerrada' ||
        cDataExistente.status === 'kill');
    let pedidosLegadosParaLimpar = [];

    if (comandaSnap.exists) {
      if (!ehVisitaAnteriorEncerrada && !STATUS_COMANDA_PERMITIDOS.has(cDataExistente.status)) {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'Esta comanda já solicitou fechamento ou foi encerrada no caixa.'
        );
      }
      if (!ehVisitaAnteriorEncerrada && cDataExistente.restauranteId && cDataExistente.restauranteId !== realRestauranteId) {
        throw new functions.https.HttpsError('permission-denied', 'Comanda pertence a outro restaurante.');
      }
      if (ehVisitaAnteriorEncerrada) {
        const pedidosLegadosSnap = await t.get(comandaRef.collection('pedidos'));
        pedidosLegadosParaLimpar = pedidosLegadosSnap.docs;
        if (pedidosLegadosParaLimpar.length + 5 > MAX_ESCRITAS_POR_TRANSACAO) {
          throw new functions.https.HttpsError(
            'failed-precondition',
            'Histórico residual da comanda excede o limite operacional de reabertura.'
          );
        }
      }
    }

    const menuMap = new Map();
    menuSnaps.forEach((snap) => {
      if (snap.exists) menuMap.set(snap.id, snap.data() || {});
    });

    const { itensValidados, subtotalCentavos, subtotalServidor } = validarEConstruirItensPedido({
      itensRequest: itensNormalizadosRequest,
      rawItensPayload: itens,
      menuMap,
      opcoesGlobaisMap,
      restData,
      subtotalEsperadoCentavos: payload?.subtotalEsperadoCentavos,
      subtotalPayload: payload?.subtotal,
    });
    const roteamento = classificarRoteamentoItensPedido(itensValidados, restData.especializacao);

    const payloadHash = gerarHashPayloadPedido({
      origem: 'garcom',
      restauranteId: realRestauranteId,
      mesa: mesaStr,
      clienteId: clienteIdLimpo,
      nomeCliente: nomeLimpo,
      itens: itensValidados,
    });

    const agoraServer = admin.firestore.FieldValue.serverTimestamp();
    pedidosLegadosParaLimpar.forEach((oldDoc) => {
      t.delete(oldDoc.ref);
    });

    if (!comandaSnap.exists || ehVisitaAnteriorEncerrada) {
      t.set(comandaRef, {
        id: clienteIdLimpo,
        restauranteId: realRestauranteId,
        slug: realSlug,
        nomeCliente: nomeLimpo,
        mesa: mesaNumero,
        numeroMesa: mesaNumero,
        criadoEm: agoraServer,
        atualizadoEm: agoraServer,
        subtotal: subtotalServidor,
        arquivada: false,
        status: 'aguardando_pratos',
      });
    } else {
      const subtotalAtualCentavos = Math.round((Number(cDataExistente.subtotal) || 0) * 100);
      t.update(comandaRef, {
        restauranteId: realRestauranteId,
        slug: realSlug,
        nomeCliente: nomeLimpo,
        mesa: mesaNumero,
        numeroMesa: mesaNumero,
        arquivada: false,
        atualizadoEm: agoraServer,
        subtotal: (subtotalAtualCentavos + subtotalCentavos) / 100,
        status: 'aguardando_pratos',
      });
    }

    t.set(pedidoRef, {
      id: pedidoIdLimpo,
      restauranteId: realRestauranteId,
      slug: realSlug,
      clienteId: clienteIdLimpo,
      nomeCliente: nomeLimpo,
      mesa: mesaNumero,
      numeroMesa: mesaNumero,
      itens: itensValidados,
      subtotal: subtotalServidor,
      origem: 'garcom',
      lancadoPorUid: authUid,
      requerProducao: roteamento.requerProducao,
      temItensEntregaDireta: roteamento.temItensEntregaDireta,
      fluxoOperacional: roteamento.fluxoOperacional,
      ...(roteamento.tipoEstacao ? { tipoEstacao: roteamento.tipoEstacao } : {}),
      requestHash,
      payloadHash,
      status: roteamento.statusInicialPedido,
      criadoEm: agoraServer,
    });

    if (roteamento.requerProducao) {
      t.set(kdsRef, {
        id: pedidoIdLimpo,
        restauranteId: realRestauranteId,
        mesa: mesaNumero,
        numeroMesa: mesaNumero,
        clienteId: clienteIdLimpo,
        nomeCliente: nomeLimpo,
        status: 'a_fazer',
        tipoEstacao: roteamento.tipoEstacao,
        temItensEntregaDireta: roteamento.temItensEntregaDireta,
        ...(roteamento.temItensEntregaDireta
          ? {
              itensEntregaDireta: roteamento.itensEntregaDireta.map((i) => ({
                menuItemId: i.menuItemId,
                nome: i.nome,
                quantidade: i.quantidade,
              })),
            }
          : {}),
        pedidoRefPath: pedidoRef.path,
        requestHash,
        payloadHash,
        itens: mapearItensParaTicketKds(roteamento.itensProducao),
        criadoEm: agoraServer,
      });
    }

    t.set(idempRef, {
      pedidoId: pedidoIdLimpo,
      origem: 'garcom',
      lancadoPorUid: authUid,
      restauranteId: realRestauranteId,
      mesa: mesaStr,
      clienteId: clienteIdLimpo,
      requestHash,
      payloadHash,
      subtotal: subtotalServidor,
      requerProducao: roteamento.requerProducao,
      fluxoOperacional: roteamento.fluxoOperacional,
      kdsTicketId: roteamento.requerProducao ? pedidoIdLimpo : null,
      pedidoRefPath: pedidoRef.path,
      criadoEm: agoraServer,
    });

    resultadoTx = {
      sucesso: true,
      idempotente: false,
      pedidoId: pedidoIdLimpo,
      kdsTicketId: roteamento.requerProducao ? pedidoIdLimpo : null,
      subtotal: subtotalServidor,
      requerProducao: roteamento.requerProducao,
      fluxoOperacional: roteamento.fluxoOperacional,
    };
  });

  return resultadoTx;
}

async function resolverRestDoc(firestoreDb, restauranteId) {
  let restDoc = await firestoreDb.collection('restaurantes').doc(String(restauranteId)).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', String(restauranteId)).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) {
    throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  }
  return restDoc;
}

const MAX_COMANDAS_POR_OPERACAO = 50;
const MAX_ESCRITAS_POR_TRANSACAO = 450;

function normalizarIdsComanda(comandasIds) {
  if (!Array.isArray(comandasIds)) {
    throw new functions.https.HttpsError('invalid-argument', 'A lista de comandas é inválida.');
  }
  const ids = Array.from(
    new Set(comandasIds.map((id) => normalizarIdDocumentoOperacional(id, 'Identificador de comanda')))
  );
  if (ids.length === 0 || ids.length > MAX_COMANDAS_POR_OPERACAO) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      `Informe entre 1 e ${MAX_COMANDAS_POR_OPERACAO} comandas.`
    );
  }
  return ids;
}

/**
 * Atualiza a taxa de serviço das comandas abertas de uma mesa (equipe ativa).
 * Transacional: rejeita comanda inexistente, de outro restaurante ou já encerrada.
 */
async function executarDefinirTaxaServicoMesa(firestoreDb, authUid, authToken, payload) {
  const { restauranteId, mesa, comandasIds, ativa } = payload || {};
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }
  if (!restauranteId || mesa === undefined || mesa === null || !Array.isArray(comandasIds)) {
    throw new functions.https.HttpsError('invalid-argument', 'Parâmetros inválidos para taxa de serviço.');
  }
  if (typeof ativa !== 'boolean') {
    throw new functions.https.HttpsError('invalid-argument', 'O campo ativa deve ser booleano.');
  }

  const restDoc = await resolverRestDoc(firestoreDb, restauranteId);
  await verificarPermissaoOperacionalRestaurante(
    firestoreDb,
    restDoc,
    authUid,
    authToken,
    ['owner', 'admin', 'garcom']
  );

  const { mesaId: mesaStr } = normalizarMesaIdentificador(mesa);
  const ids = normalizarIdsComanda(comandasIds);
  const refs = ids.map((cId) =>
    restDoc.ref.collection('mesas').doc(mesaStr).collection('comandas_abertas').doc(cId)
  );
  const agoraServer = admin.firestore.FieldValue.serverTimestamp();

  await firestoreDb.runTransaction(async (t) => {
    const snaps = await t.getAll(...refs);
    snaps.forEach((snap) => {
      if (!snap.exists) {
        throw new functions.https.HttpsError('not-found', 'Comanda não encontrada.');
      }
      const c = snap.data() || {};
      if (c.restauranteId && c.restauranteId !== restDoc.id) {
        throw new functions.https.HttpsError('permission-denied', 'Comanda não pertence a este restaurante.');
      }
      if (c.status === 'pago' || c.arquivada === true) {
        throw new functions.https.HttpsError('failed-precondition', 'Comanda já encerrada.');
      }
    });
    refs.forEach((ref) => {
      t.update(ref, { taxaServicoAtiva: ativa, atualizadoEm: agoraServer });
    });
  });

  return { sucesso: true, taxaServicoAtiva: ativa };
}

/**
 * Fecha uma comanda individual: comanda, pedidos e tickets KDS são lidos e gravados
 * na mesma transação. Idempotente: repetir a chamada em comanda já paga retorna sucesso sem reescrever.
 */
async function executarFecharComanda(firestoreDb, authUid, authToken, payload) {
  const { restauranteId, mesa, clienteId } = payload || {};
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }
  if (!restauranteId || mesa === undefined || mesa === null || !clienteId) {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId, mesa e clienteId são obrigatórios.');
  }

  const restDoc = await resolverRestDoc(firestoreDb, restauranteId);
  await verificarPermissaoOperacionalRestaurante(
    firestoreDb,
    restDoc,
    authUid,
    authToken,
    ['owner', 'admin', 'garcom']
  );

  const { mesaId: mesaStr } = normalizarMesaIdentificador(mesa);
  const cId = normalizarIdDocumentoOperacional(clienteId, 'Identificador da comanda');
  const comandaRef = restDoc.ref.collection('mesas').doc(mesaStr).collection('comandas_abertas').doc(cId);
  const restData = restDoc.data() || {};
  // ID único por fechamento. Fica fora do callback transacional para permanecer estável
  // quando o Firestore reexecuta a transação por conflito.
  const selloutEventId = crypto.randomBytes(32).toString('hex');
  const selloutOutboxRef = restDoc.ref.collection('_sellout_outbox').doc(selloutEventId);
  const movId = `pag_${mesaStr}_${cId}_${selloutEventId.slice(0, 12)}`.slice(0, 120);
  const movRef = restDoc.ref.collection('movimentacoes_caixa').doc(movId);
  const agoraServer = admin.firestore.FieldValue.serverTimestamp();
  const agoraIso = new Date().toISOString();
  let resultado = null;

  await firestoreDb.runTransaction(async (t) => {
    const comandaSnap = await t.get(comandaRef);
    if (!comandaSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Comanda não encontrada.');
    }
    const c = comandaSnap.data() || {};
    if (c.restauranteId && c.restauranteId !== restDoc.id) {
      throw new functions.https.HttpsError('permission-denied', 'Comanda não pertence a este restaurante.');
    }
    if (c.status === 'pago') {
      resultado = { sucesso: true, idempotente: true };
      return;
    }

    const pedidosSnap = await t.get(comandaRef.collection('pedidos'));
    const pedidosAtivos = pedidosSnap.docs.filter((d) => {
      const s = (d.data() || {}).status;
      return s !== 'cancelado' && s !== 'estornado';
    });
    if (pedidosAtivos.length * 2 + 4 > MAX_ESCRITAS_POR_TRANSACAO) {
      throw new functions.https.HttpsError('failed-precondition', 'Comanda excede o limite operacional de pedidos.');
    }
    const kdsRefs = pedidosAtivos.map((d) => restDoc.ref.collection('kds_tickets').doc(d.id));
    const [kdsSnaps, selloutOutboxSnap, movSnap] = await Promise.all([
      kdsRefs.length > 0 ? t.getAll(...kdsRefs) : Promise.resolve([]),
      t.get(selloutOutboxRef),
      t.get(movRef),
    ]);

    // Subtotal autoritativo recalculado dos pedidos ativos (fallback seguro para comanda sem pedidos individuais)
    let subtotalAtivoCentavos = 0;
    if (pedidosAtivos.length > 0) {
      pedidosAtivos.forEach((pedDoc) => {
        subtotalAtivoCentavos += Math.round((Number(pedDoc.data()?.subtotal) || 0) * 100);
      });
    } else {
      subtotalAtivoCentavos = Math.max(0, Math.round((Number(c.subtotal) || 0) * 100));
    }
    const taxaPctRaw = Number(restData.configuracoes?.taxaServico);
    const taxaPct = Number.isFinite(taxaPctRaw) && taxaPctRaw >= 0 && taxaPctRaw <= 30 ? taxaPctRaw : 10;
    const taxaAtiva = c.taxaServicoAtiva !== false;
    const taxaServicoCentavos = taxaAtiva ? Math.round(subtotalAtivoCentavos * (taxaPct / 100)) : 0;
    const valorTotalCentavos = subtotalAtivoCentavos + taxaServicoCentavos;

    // Compatibilidade com pedidos antigos: recupera origem patrocinada pelo menu server-side
    // somente para itens cujo ID tem prefixo reservado spn- e ainda não carregam origem.
    const legacySponsorIds = Array.from(new Set(pedidosAtivos.flatMap((pedDoc) =>
      (Array.isArray(pedDoc.data()?.itens) ? pedDoc.data().itens : [])
        .filter((it) => !it.origemPatrocinadorId && typeof it.menuItemId === 'string' && it.menuItemId.startsWith('spn-'))
        .map((it) => it.menuItemId)
    )));
    const legacyMenuRefs = legacySponsorIds.map((id) => restDoc.ref.collection('cardapio').doc(id));
    const legacyMenuSnaps = legacyMenuRefs.length ? await t.getAll(...legacyMenuRefs) : [];
    const legacySponsorMap = new Map();
    legacyMenuSnaps.forEach((snap) => {
      if (snap.exists && typeof snap.data()?.origemPatrocinadorId === 'string') {
        legacySponsorMap.set(snap.id, snap.data().origemPatrocinadorId);
      }
    });

    const selloutAgg = new Map();
    pedidosAtivos.forEach((pedDoc) => {
      const pedido = pedDoc.data() || {};
      (Array.isArray(pedido.itens) ? pedido.itens : []).forEach((item) => {
        const patrocinadorId = item.origemPatrocinadorId || legacySponsorMap.get(item.menuItemId);
        const itemId = String(item.menuItemId || '').replace(/^spn-/, '');
        const quantidade = Number(item.quantidade);
        const unitarioCentavos = Math.round(Number(item.precoFinal) * 100);
        if (!patrocinadorId || !itemId || itemId.includes('/') ||
            !Number.isInteger(quantidade) || quantidade < 1 ||
            !Number.isSafeInteger(unitarioCentavos) || unitarioCentavos < 0) return;
        const key = patrocinadorId + '|' + itemId;
        const atual = selloutAgg.get(key) || {
          patrocinadorId, itemId, itemNome: String(item.nome || itemId),
          quantidade: 0, valorTotalCentavos: 0,
        };
        atual.quantidade += quantidade;
        atual.valorTotalCentavos += unitarioCentavos * quantidade;
        selloutAgg.set(key, atual);
      });
    });
    const itensSellout = Array.from(selloutAgg.values());
    if (itensSellout.length > 200) {
      throw new functions.https.HttpsError('failed-precondition', 'Comanda excede o limite seguro de itens patrocinados para fechamento.');
    }

    pedidosAtivos.forEach((pedDoc) => {
      t.update(pedDoc.ref, { status: 'pago', fechadoEm: agoraIso, atualizadoEm: agoraServer });
    });
    kdsSnaps.forEach((kdsSnap) => {
      if (kdsSnap.exists) {
        t.update(kdsSnap.ref, { status: 'entregue', fechadoEm: agoraIso, atualizadoEm: agoraServer });
      }
    });

    t.update(comandaRef, {
      status: 'pago',
      pagoEm: agoraServer,
      encerradaEm: agoraServer,
      encerradaPorUid: authUid,
      movimentacaoFechamentoId: movId,
      atualizadoEm: agoraServer,
    });
    if (!movSnap.exists) {
      const movPayload = {
        idempotencyKey: movId,
        sessaoMesaId: cId,
        mesa: Number(mesaStr) || mesaStr,
        tipo: 'pagamento_total',
        subtotalCentavos: subtotalAtivoCentavos,
        taxaServicoCentavos,
        valorCentavos: valorTotalCentavos,
        entraNoFaturamento: true,
        metodoPagamento: c.metodoPagamento || null,
        operadorUid: authUid,
        motivo: null,
        criadoEm: agoraServer,
      };
      if (typeof t.create === 'function') {
        t.create(movRef, movPayload);
      } else {
        t.set(movRef, movPayload);
      }
    }
    if (itensSellout.length > 0 && !selloutOutboxSnap.exists) {
      t.create(selloutOutboxRef, {
        eventId: selloutEventId,
        restauranteId: restDoc.id,
        mesa: mesaStr,
        comandaId: cId,
        itens: itensSellout,
        criadoEm: agoraServer,
        processado: false,
      });
    }
    resultado = {
      sucesso: true,
      idempotente: false,
      movimentacaoId: movId,
      valorCentavos: valorTotalCentavos,
    };
  });

  return resultado;
}

/**
 * Cancela um pedido ativo no backend de forma atômica, atualizando o ticket KDS
 * e recalculando o subtotal da comanda a partir dos pedidos restantes.
 */
async function executarCancelarPedido(firestoreDb, authUid, authToken, payload) {
  const { restauranteId, mesa, clienteId, pedidoId, motivo } = payload || {};
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }
  if (!restauranteId || mesa === undefined || mesa === null || !clienteId || !pedidoId) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Campos restauranteId, mesa, clienteId e pedidoId são obrigatórios.'
    );
  }

  const restDoc = await resolverRestDoc(firestoreDb, restauranteId);
  await verificarPermissaoOperacionalRestaurante(
    firestoreDb,
    restDoc,
    authUid,
    authToken,
    ['owner', 'admin', 'garcom', 'cozinha']
  );
  const operadorInfo = await resolverNomeOperadorAuditoria(
    restDoc,
    authUid,
    authToken,
    payload?.operadorNome
  );

  const { mesaId: mesaStr, numero: mesaNumero } = normalizarMesaIdentificador(mesa);
  const cId = normalizarIdDocumentoOperacional(clienteId, 'Identificador da comanda');
  const pId = normalizarIdDocumentoOperacional(pedidoId, 'Identificador do pedido');
  const motivoLimpo = String(motivo || '').trim().slice(0, 200) || null;

  const comandaRef = restDoc.ref.collection('mesas').doc(mesaStr).collection('comandas_abertas').doc(cId);
  const pedidoRef = comandaRef.collection('pedidos').doc(pId);
  const kdsRef = restDoc.ref.collection('kds_tickets').doc(pId);
  const auditRef = restDoc.ref.collection('eventos_auditoria').doc(`ss_canc_${pId}`);
  const agoraServer = admin.firestore.FieldValue.serverTimestamp();
  let resultado = null;

  await firestoreDb.runTransaction(async (t) => {
    const [comandaSnap, pedidoSnap, kdsSnap, pedidosSnap] = await Promise.all([
      t.get(comandaRef),
      t.get(pedidoRef),
      t.get(kdsRef),
      t.get(comandaRef.collection('pedidos')),
    ]);

    if (!comandaSnap.exists || !pedidoSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Comanda ou pedido não encontrado.');
    }

    const cData = comandaSnap.data() || {};
    const pData = pedidoSnap.data() || {};
    if (cData.restauranteId && cData.restauranteId !== restDoc.id) {
      throw new functions.https.HttpsError('permission-denied', 'Comanda pertence a outro restaurante.');
    }
    if (cData.status === 'pago' || cData.arquivada === true) {
      throw new functions.https.HttpsError('failed-precondition', 'Não é possível cancelar pedido de comanda encerrada.');
    }
    if (pData.status === 'cancelado' || pData.status === 'estornado') {
      resultado = {
        sucesso: true,
        idempotente: true,
        subtotalAtualizado: Number(cData.subtotal || 0),
      };
      return;
    }

    const ehSelfService = pData.origem === 'self_service';
    if (ehSelfService) {
      if (operadorInfo.role === 'cozinha') {
        throw new functions.https.HttpsError(
          'permission-denied',
          'A equipe de cozinha não pode cancelar lançamentos de self-service.'
        );
      }
      if (!motivoLimpo || motivoLimpo.length < 3) {
        throw new functions.https.HttpsError(
          'invalid-argument',
          'Informe o motivo do cancelamento do lançamento self-service (mínimo 3 caracteres).'
        );
      }
      if (pData.status === 'pago') {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'Lançamentos já pagos não podem ser cancelados diretamente.'
        );
      }
    } else if (pData.status === 'entregue' || pData.status === 'pago') {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Pedidos já entregues ou pagos não podem ser cancelados diretamente.'
      );
    }

    let novoSubtotalCentavos = 0;
    pedidosSnap.docs.forEach((docPed) => {
      if (docPed.id === pId) return;
      const d = docPed.data() || {};
      if (d.status !== 'cancelado' && d.status !== 'estornado') {
        novoSubtotalCentavos += Math.round((Number(d.subtotal) || 0) * 100);
      }
    });
    const novoSubtotal = Number((novoSubtotalCentavos / 100).toFixed(2));

    t.update(pedidoRef, {
      status: 'cancelado',
      canceladoPorUid: authUid,
      ...(ehSelfService ? { canceladoPorNome: operadorInfo.nome } : {}),
      motivoCancelamento: motivoLimpo,
      atualizadoEm: agoraServer,
    });
    if (kdsSnap.exists) {
      t.update(kdsRef, {
        status: 'cancelado',
        atualizadoEm: agoraServer,
      });
    }
    t.update(comandaRef, {
      subtotal: novoSubtotal,
      atualizadoEm: agoraServer,
    });
    if (ehSelfService) {
      t.set(auditRef, {
        id: `ss_canc_${pId}`,
        tipo: 'self_service_cancelamento',
        restauranteId: restDoc.id,
        mesa: mesaNumero,
        clienteId: cId,
        pedidoId: pId,
        valorCanceladoCentavos: Math.round((Number(pData.subtotal) || 0) * 100),
        motivo: motivoLimpo,
        operadorUid: authUid,
        operadorNome: operadorInfo.nome,
        criadoEm: agoraServer,
      });
    }

    resultado = {
      sucesso: true,
      idempotente: false,
      subtotalAtualizado: novoSubtotal,
    };
  });

  return resultado;
}

/**
 * Abre (ou retoma) sessão ativa na comanda do cliente para Self-Service Assistido e emite
 * código QR assinado por HMAC para conferência na balança/balcão.
 */
async function executarAbrirSessaoSelfService(firestoreDb, authUid, payload) {
  const { restauranteId, slug, mesa, mesaToken, qrCredencial, nomeCliente } = payload || {};
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }
  if (!restauranteId || mesa === undefined || mesa === null || String(mesa).trim() === '') {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId e mesa são obrigatórios.');
  }
  const nomeLimpo = String(nomeCliente || '').trim().slice(0, 80);
  if (!nomeLimpo) {
    throw new functions.https.HttpsError('invalid-argument', 'Informe seu nome para identificar a comanda.');
  }

  const restDoc = await resolverRestDoc(firestoreDb, restauranteId);
  const restData = restDoc.data() || {};
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError('failed-precondition', 'Este estabelecimento está suspenso no momento.');
  }
  const configSs = normalizarConfigSelfService(restData.configuracoes?.selfService);
  if (!configSs.ativo) {
    throw new functions.https.HttpsError('failed-precondition', 'O módulo de Self-Service não está ativo neste estabelecimento.');
  }

  const realRestauranteId = restDoc.id;
  const realSlug = String(restData.slug || realRestauranteId);
  if (slug && String(slug).trim() !== realSlug && String(slug).trim() !== realRestauranteId) {
    throw new functions.https.HttpsError('invalid-argument', 'Identificador slug incompatível com o restaurante.');
  }

  const { mesaId: mesaStr, numero: mesaNumero } = normalizarMesaIdentificador(mesa);
  validarLimiteMesaLicenciado(restData, mesaNumero);

  const mesaRef = restDoc.ref.collection('mesas').doc(mesaStr);
  const comandaRef = mesaRef.collection('comandas_abertas').doc(authUid);
  const expMillis = Date.now() + MESA_SESSION_TTL_MS;
  let resultado = null;

  await firestoreDb.runTransaction(async (t) => {
    const [mesaSnap, comandaSnap] = await Promise.all([t.get(mesaRef), t.get(comandaRef)]);
    if (!mesaSnap.exists) {
      throw new functions.https.HttpsError('failed-precondition', 'Mesa não cadastrada ou não habilitada.');
    }
    const mData = mesaSnap.data() || {};
    if (mData.ativa !== true || mData.statusEstrutural === 'inativa' || mData.statusEstrutural === 'bloqueada') {
      throw new functions.https.HttpsError('failed-precondition', 'Esta mesa está inativa ou bloqueada.');
    }

    const qrVersaoAtual = Number(mData.qrVersao) || 1;
    let sessaoValida = false;
    let tokenEmitido = typeof mesaToken === 'string' ? mesaToken : null;

    if (tokenEmitido && verificarMesaToken(tokenEmitido, realRestauranteId, mesaStr, authUid, qrVersaoAtual)) {
      sessaoValida = true;
    } else if (typeof qrCredencial === 'string' && qrCredencial.trim().length >= 16) {
      const hashRecebido = hashQrCredencial(qrCredencial.trim());
      if (typeof mData.qrCredencialHash === 'string' && compararSegredoConstante(hashRecebido, mData.qrCredencialHash)) {
        sessaoValida = true;
        tokenEmitido = assinarMesaToken(realRestauranteId, mesaStr, authUid, expMillis, qrVersaoAtual);
      }
    }

    if (!sessaoValida) {
      throw new functions.https.HttpsError(
        'permission-denied',
        'Sessão da mesa inválida ou expirada. Escaneie o QR Code físico da mesa novamente.'
      );
    }

    if (mData.statusEstrutural === 'reservada' && !comandaSnap.exists) {
      throw new functions.https.HttpsError('failed-precondition', 'Esta mesa está reservada. Solicite liberação ao atendente.');
    }

    const agoraServer = admin.firestore.FieldValue.serverTimestamp();
    const cData = comandaSnap.exists ? comandaSnap.data() || {} : {};
    const ehReaberturaEncerrada =
      comandaSnap.exists &&
      (cData.arquivada === true ||
        cData.status === 'arquivada' ||
        cData.status === 'encerrada' ||
        cData.status === 'kill');

    if (comandaSnap.exists && !ehReaberturaEncerrada && cData.status === 'pago') {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Esta comanda já foi paga. Aguarde a liberação da mesa para abrir uma nova visita.'
      );
    }

    if (!comandaSnap.exists || ehReaberturaEncerrada) {
      let pedidosLegados = [];
      if (ehReaberturaEncerrada) {
        const legSnap = await t.get(comandaRef.collection('pedidos'));
        pedidosLegados = legSnap.docs;
        if (pedidosLegados.length + 2 > MAX_ESCRITAS_POR_TRANSACAO) {
          throw new functions.https.HttpsError(
            'failed-precondition',
            'Histórico residual da comanda excede o limite operacional de reabertura.'
          );
        }
      }
      pedidosLegados.forEach((oldDoc) => t.delete(oldDoc.ref));
      t.set(comandaRef, {
        id: authUid,
        restauranteId: realRestauranteId,
        slug: realSlug,
        nomeCliente: nomeLimpo,
        mesa: mesaNumero,
        numeroMesa: mesaNumero,
        subtotal: 0,
        arquivada: false,
        status: 'pedindo',
        tipoSessao: 'self_service',
        criadoEm: agoraServer,
        atualizadoEm: agoraServer,
      });
    } else {
      t.update(comandaRef, {
        nomeCliente: nomeLimpo,
        tipoSessao: 'self_service',
        atualizadoEm: agoraServer,
      });
    }

    const comandaQrCodigo = assinarCodigoComandaSelfService(
      realRestauranteId,
      mesaStr,
      authUid,
      expMillis
    );

    resultado = {
      sucesso: true,
      restauranteId: realRestauranteId,
      mesa: mesaNumero,
      clienteId: authUid,
      nomeCliente: nomeLimpo,
      comandaQrCodigo,
      comandaQrExpiraEm: expMillis,
      mesaToken: tokenEmitido,
    };
  });

  return resultado;
}

/**
 * Lança consumo conferido do Self-Service na comanda unificada do cliente (sem gerar ticket de cozinha),
 * com cálculo integral server-side, idempotência, reabertura controlada e trilha append-only em eventos_auditoria.
 */
async function executarLancamentoSelfService(firestoreDb, authUid, authToken, payload) {
  const {
    restauranteId,
    pedidoId,
    comandaQrCodigo,
    mesa,
    clienteId,
    nomeCliente,
    modalidade,
    pesoBrutoG,
    taraG,
    taraRecipienteId,
    quantidade,
    valorEsperadoCentavos,
    observacao,
    operadorNome,
    corrigindoPedidoId,
    motivoCorrecao,
    reabrirSeContaPedida,
  } = payload || {};

  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }
  if (!restauranteId || !pedidoId) {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId e pedidoId são obrigatórios.');
  }

  const pedidoIdLimpo = String(pedidoId).trim();
  if (!PEDIDO_ID_REGEX.test(pedidoIdLimpo)) {
    throw new functions.https.HttpsError('invalid-argument', 'Formato de pedidoId inválido.');
  }

  const restDoc = await resolverRestDoc(firestoreDb, restauranteId);
  await verificarPermissaoOperacionalRestaurante(
    firestoreDb,
    restDoc,
    authUid,
    authToken,
    ['owner', 'admin', 'garcom']
  );

  const restData = restDoc.data() || {};
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError('failed-precondition', 'Estabelecimento suspenso; lançamentos bloqueados.');
  }

  const realRestauranteId = restDoc.id;
  const realSlug = String(restData.slug || realRestauranteId);

  let mesaStr;
  let mesaNumero;
  let clienteIdLimpo;
  if (comandaQrCodigo) {
    const verificado = decodificarEVerificarCodigoComandaQr(comandaQrCodigo, realRestauranteId);
    mesaStr = verificado.mesaStr;
    mesaNumero = verificado.mesaNumero;
    clienteIdLimpo = verificado.clienteId;
  } else {
    if (mesa === undefined || mesa === null || String(mesa).trim() === '') {
      throw new functions.https.HttpsError('invalid-argument', 'Informe a mesa ou escaneie o QR da comanda.');
    }
    const normMesa = normalizarMesaIdentificador(mesa);
    mesaStr = normMesa.mesaId;
    mesaNumero = normMesa.numero;
    clienteIdLimpo = normalizarIdDocumentoOperacional(clienteId, 'Identificador da comanda');
  }

  validarLimiteMesaLicenciado(restData, mesaNumero);

  let corrigindoPedidoIdLimpo = null;
  let motivoCorrecaoLimpo = null;
  if (corrigindoPedidoId !== undefined && corrigindoPedidoId !== null && String(corrigindoPedidoId).trim() !== '') {
    corrigindoPedidoIdLimpo = normalizarIdDocumentoOperacional(corrigindoPedidoId, 'Pedido a corrigir');
    if (corrigindoPedidoIdLimpo === pedidoIdLimpo) {
      throw new functions.https.HttpsError('invalid-argument', 'O pedido de correção deve ter um novo pedidoId.');
    }
    motivoCorrecaoLimpo = String(motivoCorrecao || '').trim().slice(0, 200);
    if (motivoCorrecaoLimpo.length < 3) {
      throw new functions.https.HttpsError(
        'invalid-argument',
        'Informe o motivo da correção (mínimo 3 caracteres).'
      );
    }
  }

  const calc = calcularLancamentoSelfService(
    restData.configuracoes?.selfService,
    {
      modalidade,
      pesoBrutoG,
      taraG,
      taraRecipienteId,
      quantidade,
      valorEsperadoCentavos,
    },
    (code, msg) => new functions.https.HttpsError(code, msg)
  );

  const operador = await resolverNomeOperadorAuditoria(restDoc, authUid, authToken, operadorNome);
  const obsLimpa = String(observacao || '').trim().slice(0, 200);
  const nomeClienteFallback = String(nomeCliente || '').trim().slice(0, 80) || 'Cliente Self-Service';

  const requestHash = gerarHashPayloadPedido({
    origem: 'self_service',
    restauranteId: realRestauranteId,
    mesa: mesaStr,
    clienteId: clienteIdLimpo,
    modalidade: calc.modalidade,
    pesoBrutoG: calc.snapshotBase.pesoBrutoG ?? null,
    taraG: calc.snapshotBase.taraG ?? null,
    taraRecipienteId: taraRecipienteId || null,
    quantidade: calc.quantidade,
    obsLimpa,
    corrigindoPedidoIdLimpo,
    motivoCorrecaoLimpo,
  });

  const mesaRef = restDoc.ref.collection('mesas').doc(mesaStr);
  const comandaRef = mesaRef.collection('comandas_abertas').doc(clienteIdLimpo);
  const pedidoRef = comandaRef.collection('pedidos').doc(pedidoIdLimpo);
  const idempRef = restDoc.ref.collection('_pedido_idempotency').doc(pedidoIdLimpo);
  const auditRef = restDoc.ref.collection('eventos_auditoria').doc(`ss_${pedidoIdLimpo}`);
  const pedidoCorrigidoRef = corrigindoPedidoIdLimpo
    ? comandaRef.collection('pedidos').doc(corrigindoPedidoIdLimpo)
    : null;

  let resultadoTx = null;

  await firestoreDb.runTransaction(async (t) => {
    const leituras = [
      t.get(mesaRef),
      t.get(comandaRef),
      t.get(pedidoRef),
      t.get(idempRef),
      t.get(comandaRef.collection('pedidos')),
    ];
    if (pedidoCorrigidoRef) leituras.push(t.get(pedidoCorrigidoRef));
    const snaps = await Promise.all(leituras);
    const [mesaSnap, comandaSnap, pedidoSnap, idempSnap, pedidosComandaSnap] = snaps;
    const pedidoCorrigidoSnap = pedidoCorrigidoRef ? snaps[5] : null;

    if (idempSnap.exists) {
      const idempData = idempSnap.data() || {};
      const mesmoContexto =
        idempData.restauranteId === realRestauranteId &&
        String(idempData.mesa) === mesaStr &&
        idempData.clienteId === clienteIdLimpo &&
        idempData.origem === 'self_service';
      if (!mesmoContexto || idempData.requestHash !== requestHash) {
        throw new functions.https.HttpsError(
          'already-exists',
          'Este identificador de pedido já foi utilizado com outro conteúdo ou comanda.'
        );
      }
      resultadoTx = {
        sucesso: true,
        idempotente: true,
        pedidoId: pedidoIdLimpo,
        kdsTicketId: null,
        requerProducao: false,
        valorLancado: idempData.valorLancado ?? calc.valorReais,
        subtotalComanda: idempData.subtotal,
      };
      return;
    }

    if (pedidoSnap.exists) {
      throw new functions.https.HttpsError(
        'already-exists',
        'Conflito de identificador: este pedidoId já está registrado.'
      );
    }

    if (!mesaSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Mesa não cadastrada neste restaurante.');
    }
    const mesaData = mesaSnap.data() || {};
    if (mesaData.ativa !== true || ['inativa', 'bloqueada'].includes(mesaData.statusEstrutural)) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Mesa inexistente, inativa ou bloqueada para atendimento.'
      );
    }
    if (mesaData.statusEstrutural === 'reservada' && !comandaSnap.exists) {
      throw new functions.https.HttpsError('failed-precondition', 'Mesa reservada para atendimento.');
    }

    const cData = comandaSnap.exists ? comandaSnap.data() || {} : {};
    const ehVisitaAnteriorEncerrada =
      comandaSnap.exists &&
      (cData.arquivada === true ||
        cData.status === 'arquivada' ||
        cData.status === 'encerrada' ||
        cData.status === 'kill');

    let houveReaberturaContaPedida = false;
    if (comandaSnap.exists && !ehVisitaAnteriorEncerrada) {
      if (cData.restauranteId && cData.restauranteId !== realRestauranteId) {
        throw new functions.https.HttpsError('permission-denied', 'Comanda pertence a outro restaurante.');
      }
      if (cData.status === 'pago') {
        throw new functions.https.HttpsError('failed-precondition', 'Comanda já encerrada e paga no caixa.');
      }
      if (cData.status === 'conta_pedida') {
        if (reabrirSeContaPedida !== true) {
          throw new functions.https.HttpsError(
            'failed-precondition',
            'Esta comanda já solicitou fechamento. Confirme a reabertura para lançar consumo adicional.'
          );
        }
        houveReaberturaContaPedida = true;
      }
    }

    let pedidosLegadosParaLimpar = [];
    if (ehVisitaAnteriorEncerrada) {
      pedidosLegadosParaLimpar = pedidosComandaSnap.docs;
      if (pedidosLegadosParaLimpar.length + 6 > MAX_ESCRITAS_POR_TRANSACAO) {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'Histórico residual da comanda excede o limite operacional de reabertura.'
        );
      }
    }

    if (corrigindoPedidoIdLimpo) {
      if (!pedidoCorrigidoSnap || !pedidoCorrigidoSnap.exists) {
        throw new functions.https.HttpsError('not-found', 'Lançamento original para correção não encontrado.');
      }
      const origData = pedidoCorrigidoSnap.data() || {};
      if (origData.origem !== 'self_service') {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'Somente lançamentos de self-service podem ser corrigidos por este fluxo.'
        );
      }
      if (origData.status === 'cancelado' || origData.status === 'estornado' || origData.status === 'pago') {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'Este lançamento já foi cancelado, estornado ou pago.'
        );
      }
    }

    let somaExistenteCentavos = 0;
    if (!ehVisitaAnteriorEncerrada) {
      pedidosComandaSnap.docs.forEach((docPed) => {
        if (corrigindoPedidoIdLimpo && docPed.id === corrigindoPedidoIdLimpo) return;
        const pd = docPed.data() || {};
        if (pd.status !== 'cancelado' && pd.status !== 'estornado') {
          somaExistenteCentavos += Math.round((Number(pd.subtotal) || 0) * 100);
        }
      });
    }
    const novoSubtotalCentavos = somaExistenteCentavos + calc.valorCentavos;
    if (!Number.isSafeInteger(novoSubtotalCentavos) || novoSubtotalCentavos > MAX_SUBTOTAL_CENTAVOS) {
      throw new functions.https.HttpsError('failed-precondition', 'Subtotal da comanda excede o limite operacional.');
    }
    const novoSubtotalComanda = Number((novoSubtotalCentavos / 100).toFixed(2));

    const agoraServer = admin.firestore.FieldValue.serverTimestamp();
    const agoraIso = new Date().toISOString();
    const nomeClienteFinal =
      !ehVisitaAnteriorEncerrada && typeof cData.nomeCliente === 'string' && cData.nomeCliente.trim()
        ? cData.nomeCliente.trim()
        : nomeClienteFallback;

    const selfServiceSnapshot = {
      ...calc.snapshotBase,
      conferidoPorUid: authUid,
      conferidoPorNome: operador.nome,
      conferidoEm: agoraIso,
      ...(obsLimpa ? { observacao: obsLimpa } : {}),
      ...(corrigindoPedidoIdLimpo ? { corrigindoPedidoId: corrigindoPedidoIdLimpo } : {}),
    };

    const payloadHash = gerarHashPayloadPedido({
      origem: 'self_service',
      restauranteId: realRestauranteId,
      mesa: mesaStr,
      clienteId: clienteIdLimpo,
      valorCentavos: calc.valorCentavos,
      selfServiceSnapshot,
    });

    pedidosLegadosParaLimpar.forEach((oldDoc) => t.delete(oldDoc.ref));

    if (!comandaSnap.exists || ehVisitaAnteriorEncerrada) {
      t.set(comandaRef, {
        id: clienteIdLimpo,
        restauranteId: realRestauranteId,
        slug: realSlug,
        nomeCliente: nomeClienteFinal,
        mesa: mesaNumero,
        numeroMesa: mesaNumero,
        subtotal: novoSubtotalComanda,
        arquivada: false,
        status: 'aguardando_pratos',
        tipoSessao: 'self_service',
        criadoEm: agoraServer,
        atualizadoEm: agoraServer,
      });
    } else {
      t.update(comandaRef, {
        restauranteId: realRestauranteId,
        slug: realSlug,
        nomeCliente: nomeClienteFinal,
        mesa: mesaNumero,
        numeroMesa: mesaNumero,
        subtotal: novoSubtotalComanda,
        arquivada: false,
        status: 'aguardando_pratos',
        atualizadoEm: agoraServer,
      });
    }

    t.set(pedidoRef, {
      id: pedidoIdLimpo,
      restauranteId: realRestauranteId,
      slug: realSlug,
      clienteId: clienteIdLimpo,
      nomeCliente: nomeClienteFinal,
      mesa: mesaNumero,
      numeroMesa: mesaNumero,
      origem: 'self_service',
      lancadoPorUid: authUid,
      lancadoPorNome: operador.nome,
      requerProducao: false,
      temItensEntregaDireta: false,
      fluxoOperacional: 'entrega_direta',
      status: 'entregue',
      subtotal: calc.valorReais,
      itens: [
        {
          menuItemId: `self-service-${calc.modalidade}`,
          nome: calc.nomeItem,
          quantidade: calc.quantidade,
          precoBaseSnapshot: calc.precoUnitarioCentavos / 100,
          precoFinal: calc.precoUnitarioCentavos / 100,
          perfilOperacional: 'pronto_entrega',
          modificadores: [],
          observacoes: obsLimpa,
        },
      ],
      selfServiceSnapshot,
      requestHash,
      payloadHash,
      criadoEm: agoraServer,
    });

    if (corrigindoPedidoIdLimpo && pedidoCorrigidoRef) {
      t.update(pedidoCorrigidoRef, {
        status: 'cancelado',
        canceladoPorUid: authUid,
        canceladoPorNome: operador.nome,
        motivoCancelamento: motivoCorrecaoLimpo,
        substituidoPorPedidoId: pedidoIdLimpo,
        atualizadoEm: agoraServer,
      });
    }

    t.set(idempRef, {
      pedidoId: pedidoIdLimpo,
      origem: 'self_service',
      lancadoPorUid: authUid,
      restauranteId: realRestauranteId,
      mesa: mesaStr,
      clienteId: clienteIdLimpo,
      requestHash,
      payloadHash,
      valorLancado: calc.valorReais,
      subtotal: novoSubtotalComanda,
      requerProducao: false,
      kdsTicketId: null,
      pedidoRefPath: pedidoRef.path,
      criadoEm: agoraServer,
    });

    t.set(auditRef, {
      id: `ss_${pedidoIdLimpo}`,
      tipo: corrigindoPedidoIdLimpo ? 'self_service_correcao' : 'self_service_lancamento',
      restauranteId: realRestauranteId,
      mesa: mesaNumero,
      clienteId: clienteIdLimpo,
      pedidoId: pedidoIdLimpo,
      ...(corrigindoPedidoIdLimpo
        ? { corrigindoPedidoId: corrigindoPedidoIdLimpo, motivo: motivoCorrecaoLimpo }
        : {}),
      ...(houveReaberturaContaPedida ? { reaberturaContaPedida: true } : {}),
      modalidade: calc.modalidade,
      valorCentavos: calc.valorCentavos,
      selfServiceSnapshot,
      operadorUid: authUid,
      operadorNome: operador.nome,
      criadoEm: agoraServer,
    });

    resultadoTx = {
      sucesso: true,
      idempotente: false,
      pedidoId: pedidoIdLimpo,
      kdsTicketId: null,
      requerProducao: false,
      valorLancado: calc.valorReais,
      subtotalComanda: novoSubtotalComanda,
      selfServiceSnapshot,
    };
  });

  return resultadoTx;
}

/**
 * Processa o outbox de sell-out criado atomicamente no fechamento da comanda.
 * Cada par evento/produto possui marcador idempotente, evitando dupla contagem em retries.
 */
async function executarProcessarSelloutOutbox(firestoreDb, restauranteId, eventId) {
  const outboxRef = firestoreDb.collection('restaurantes').doc(restauranteId)
    .collection('_sellout_outbox').doc(eventId);
  const outboxSnap = await outboxRef.get();
  if (!outboxSnap.exists) return { sucesso: false, inexistente: true };
  const outbox = outboxSnap.data() || {};
  if (outbox.processado === true) return { sucesso: true, idempotente: true };
  if (!Array.isArray(outbox.itens) || outbox.itens.length > 200) {
    throw new Error('Outbox de sell-out inválido ou acima do limite operacional.');
  }

  const MAX_RESTAURANTES_CONTABILIZADOS = 1000;
  const CONCORRENCIA_OUTBOX = 10;

  const processarItemOutbox = async (item) => {
    const patrocinadorId = String(item.patrocinadorId || '');
    const itemId = String(item.itemId || '');
    const quantidade = Number(item.quantidade);
    const valorTotalCentavos = Number(item.valorTotalCentavos);
    if (!patrocinadorId || patrocinadorId.includes('/') || !itemId || itemId.includes('/') ||
        !Number.isInteger(quantidade) || quantidade < 1 ||
        !Number.isSafeInteger(valorTotalCentavos) || valorTotalCentavos < 0) {
      throw new Error('Linha de sell-out inválida; evento preservado para auditoria.');
    }
    const patrocinadorRef = firestoreDb.collection('patrocinadores').doc(patrocinadorId);
    const metricRef = patrocinadorRef.collection('metricas_sellout').doc(itemId);
    const markerId = crypto.createHash('sha256').update(eventId + '|' + itemId).digest('hex');
    const markerRef = patrocinadorRef.collection('metricas_sellout_eventos').doc(markerId);

    await firestoreDb.runTransaction(async (tx) => {
      const [markerSnap, metricSnap] = await Promise.all([tx.get(markerRef), tx.get(metricRef)]);
      if (markerSnap.exists) return;
      const atual = metricSnap.exists ? (metricSnap.data() || {}) : {};
      const restaurantes = Array.isArray(atual.restaurantesContabilizados)
        ? atual.restaurantesContabilizados.slice(0, MAX_RESTAURANTES_CONTABILIZADOS)
        : [];
      const jaContabilizado = restaurantes.includes(restauranteId);
      if (!jaContabilizado && restaurantes.length < MAX_RESTAURANTES_CONTABILIZADOS) {
        restaurantes.push(restauranteId);
      }
      const totalRestAnterior = Number.isFinite(Number(atual.totalRestaurantesContabilizados))
        ? Number(atual.totalRestaurantesContabilizados)
        : restaurantes.length;
      const totalRestaurantesContabilizados = jaContabilizado
        ? Math.max(totalRestAnterior, restaurantes.length)
        : Math.max(totalRestAnterior + 1, restaurantes.length);

      const payloadMetric = {
        itemId,
        itemNome: String(item.itemNome || itemId),
        patrocinadorId,
        totalUnidadesVendidas: Number(atual.totalUnidadesVendidas || 0) + quantidade,
        faturamentoTotalEstimado: Number(atual.faturamentoTotalEstimado || 0) + valorTotalCentavos / 100,
        restaurantesContabilizados: restaurantes,
        totalRestaurantesContabilizados,
        ultimaVendaEm: new Date().toISOString(),
      };
      if (metricSnap.exists) tx.set(metricRef, payloadMetric, { merge: true });
      else tx.create(metricRef, payloadMetric);
      tx.create(markerRef, {
        eventId,
        restauranteId,
        itemId,
        quantidade,
        valorTotalCentavos,
        processadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    });
  };

  for (let i = 0; i < outbox.itens.length; i += CONCORRENCIA_OUTBOX) {
    const lote = outbox.itens.slice(i, i + CONCORRENCIA_OUTBOX);
    await Promise.all(lote.map((item) => processarItemOutbox(item)));
  }

  await outboxRef.update({
    processado: true,
    processadoEm: admin.firestore.FieldValue.serverTimestamp(),
  });
  return { sucesso: true, itensProcessados: outbox.itens.length };
}

/**
 * Libera a mesa: tudo em uma única transação (leituras antes das escritas).
 * O subtotal do histórico é recalculado a partir dos pedidos reais. Idempotente: comandas já
 * registradas (campo historicoSessaoId) não geram novo histórico nem nova métrica.
 */
async function executarLiberarMesa(firestoreDb, authUid, authToken, payload) {
  const { restauranteId, mesa, comandasIds, forcar, motivoEncerramento, observacaoEncerramento } = payload || {};
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }
  if (!restauranteId || mesa === undefined || mesa === null || !Array.isArray(comandasIds)) {
    throw new functions.https.HttpsError('invalid-argument', 'Parâmetros inválidos para liberação da mesa.');
  }
  const ehForcado = forcar === true;
  const motivoSeguro = String(motivoEncerramento || '').trim().slice(0, 120);
  const obsSegura = String(observacaoEncerramento || '').trim().slice(0, 300);
  if (ehForcado && !motivoSeguro) {
    throw new functions.https.HttpsError('invalid-argument', 'Informe o motivo para forçar o encerramento da mesa.');
  }

  const restDoc = await resolverRestDoc(firestoreDb, restauranteId);
  await verificarPermissaoOperacionalRestaurante(
    firestoreDb,
    restDoc,
    authUid,
    authToken,
    ['owner', 'admin', 'garcom']
  );

  const { mesaId: mesaStr } = normalizarMesaIdentificador(mesa);
  const ids = normalizarIdsComanda(comandasIds);
  const comandaRefs = ids.map((cId) =>
    restDoc.ref.collection('mesas').doc(mesaStr).collection('comandas_abertas').doc(cId)
  );
  // ID determinístico torna a liberação idempotente mesmo depois que as comandas
  // originais já foram removidas pela primeira transação concorrente.
  const chaveComandas = [...ids].sort().join('|');
  const historicoId = `sessao_${mesaStr}_${crypto.createHash('sha256').update(`${restDoc.id}|${mesaStr}|${chaveComandas}`).digest('hex').slice(0, 24)}`;
  const historicoRef = restDoc.ref.collection('historico_sessoes_mesas').doc(historicoId);
  const agoraServer = admin.firestore.FieldValue.serverTimestamp();
  let resultado = null;

  await firestoreDb.runTransaction(async (t) => {
    const [comandaSnaps, historicoSnap] = await Promise.all([
      t.getAll(...comandaRefs),
      t.get(historicoRef),
    ]);

    const pendentes = [];
    let jaRegistradas = 0;
    comandaSnaps.forEach((snap) => {
      if (!snap.exists) return;
      const c = snap.data() || {};
      if (c.restauranteId && c.restauranteId !== restDoc.id) {
        throw new functions.https.HttpsError('permission-denied', 'Comanda não pertence a este restaurante.');
      }
      if (c.historicoSessaoId) {
        jaRegistradas++;
        return;
      }
      pendentes.push({ ref: snap.ref, data: c });
    });

    if (pendentes.length === 0) {
      if (jaRegistradas > 0 || historicoSnap.exists) {
        resultado = { sucesso: true, idempotente: true, historicoId };
        return;
      }
      throw new functions.https.HttpsError('not-found', 'Nenhuma comanda encontrada para liberar.');
    }

    let subtotalRecebidoCentavos = 0;
    let subtotalNaoRecebidoCentavos = 0;
    let abertaEm = null;
    let pagaEm = null;
    let totalEscritas = 3; // histórico + métrica (+ margem)
    const operacoes = [];

    // Leituras de pedidos das comandas pendentes em paralelo (evita N+1 sequencial dentro da transação)
    const pedidosSnaps = await Promise.all(
      pendentes.map((item) => t.get(item.ref.collection('pedidos')))
    );

    for (let idx = 0; idx < pendentes.length; idx += 1) {
      const item = pendentes[idx];
      const pedidosSnap = pedidosSnaps[idx];
      let subtotalComandaCentavos = 0;
      const kdsRefs = [];
      pedidosSnap.forEach((pDoc) => {
        const pData = pDoc.data() || {};
        if (pData.status !== 'cancelado' && pData.status !== 'estornado') {
          subtotalComandaCentavos += Math.round((Number(pData.subtotal) || 0) * 100);
        }
        if (pData.requerProducao !== false) {
          kdsRefs.push(restDoc.ref.collection('kds_tickets').doc(pDoc.id));
        }
      });
      // A liberação normal é apenas pós-pagamento (ou saldo efetivamente zerado nos pedidos e na comanda).
      const temSaldoEmAberto =
        Math.round((Number(item.data.subtotal) || 0) * 100) > 0 || subtotalComandaCentavos > 0;
      if (!ehForcado && temSaldoEmAberto && (item.data.status !== 'pago' || !item.data.pagoEm)) {
        throw new functions.https.HttpsError(
          'failed-precondition',
          'A comanda precisa estar paga e encerrada pelo fluxo de fechamento antes da liberação.'
        );
      }
      totalEscritas += 1 + pedidosSnap.size * 2;
      if (totalEscritas > MAX_ESCRITAS_POR_TRANSACAO) {
        throw new functions.https.HttpsError('failed-precondition', 'Volume de pedidos excede o limite operacional da liberação.');
      }

      // O subtotal autoritativo vem exclusivamente dos pedidos não cancelados.
      // Nunca reaproveita o agregado legado da comanda quando o total recalculado é zero:
      // isso poderia registrar receita de uma sessão composta apenas por itens cancelados.
      if (item.data.status === 'pago') {
        subtotalRecebidoCentavos += subtotalComandaCentavos;
      } else {
        subtotalNaoRecebidoCentavos += subtotalComandaCentavos;
      }
      if (item.data.criadoEm && !abertaEm) abertaEm = item.data.criadoEm;
      if (item.data.pagoEm || item.data.atualizadoEm) pagaEm = item.data.pagoEm || item.data.atualizadoEm;

      operacoes.push({ item, pedidosDocs: pedidosSnap.docs, kdsRefs });
    }

    const subtotalTotal = Number((subtotalRecebidoCentavos / 100).toFixed(2));
    const valorNaoRecebido = Number((subtotalNaoRecebidoCentavos / 100).toFixed(2));
    const agora = new Date();
    const chaveMes = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
    const resumoRef = restDoc.ref.collection('metricas_consolidadas').doc(chaveMes);
    const quantidade = pendentes.length;

    const pedidosSnapshot = [];
    for (const op of operacoes) {
      op.pedidosDocs.forEach((pDoc) => {
        const pd = pDoc.data() || {};
        pedidosSnapshot.push({
          id: pDoc.id,
          clienteId: op.item.ref.id,
          nomeCliente: pd.nomeCliente || op.item.data?.nomeCliente || '',
          origem: pd.origem || 'cliente_menu',
          status: pd.status || 'entregue',
          subtotal: Number(pd.subtotal) || 0,
          ...(pd.lancadoPorUid ? { lancadoPorUid: pd.lancadoPorUid } : {}),
          ...(pd.lancadoPorNome ? { lancadoPorNome: pd.lancadoPorNome } : {}),
          ...(pd.selfServiceSnapshot ? { selfServiceSnapshot: pd.selfServiceSnapshot } : {}),
          ...(pd.motivoCancelamento ? { motivoCancelamento: pd.motivoCancelamento } : {}),
          criadoEm: pd.criadoEm || null,
          itens: Array.isArray(pd.itens) ? pd.itens : [],
        });
      });
    }

    const historicoIdFinal = historicoSnap.exists ? `${historicoId}_${Date.now()}` : historicoId;
    const historicoRefFinal = historicoSnap.exists
      ? restDoc.ref.collection('historico_sessoes_mesas').doc(historicoIdFinal)
      : historicoRef;

    for (const op of operacoes) {
      op.pedidosDocs.forEach((pDoc) => t.delete(pDoc.ref));
      op.kdsRefs.forEach((kRef) => t.delete(kRef));
      t.delete(op.item.ref);
    }

    t.set(historicoRefFinal, {
      id: historicoIdFinal,
      restauranteId: restDoc.id,
      mesa: Number(mesaStr) || mesaStr,
      subtotalTotal,
      quantidadePagantes: quantidade,
      comandasIds: pendentes.map((p) => p.ref.id),
      pedidosSnapshot,
      abertaEm: abertaEm || agoraServer,
      pagaEm: pagaEm || agoraServer,
      liberadaEm: agoraServer,
      liberadaPorUid: authUid,
      ...(ehForcado ? {
        encerramentoForcado: true,
        motivoEncerramento: motivoSeguro,
        observacaoEncerramento: obsSegura,
        valorNaoRecebido,
      } : {}),
    });

    t.set(
      resumoRef,
      {
        anoMes: chaveMes,
        restauranteId: restDoc.id,
        totalFaturado: admin.firestore.FieldValue.increment(subtotalTotal),
        totalSessoes: admin.firestore.FieldValue.increment(1),
        totalClientes: admin.firestore.FieldValue.increment(quantidade),
        ...(ehForcado ? { totalEncerramentosForcados: admin.firestore.FieldValue.increment(1) } : {}),
        atualizadoEm: agoraServer,
      },
      { merge: true }
    );

    resultado = { sucesso: true, idempotente: false, subtotalTotal, historicoId: historicoIdFinal };
  });

  return resultado;
}


function normalizarCodigoAtivacao(valor) {
  return String(valor || '').trim().toUpperCase();
}

function validarCotaLoteVoucher(lote) {
  if (lote?.ativo !== true) {
    throw new functions.https.HttpsError('failed-precondition', 'Este lote de patrocínio está inativo e não aceita novas ativações.');
  }
  const total = Number(lote?.totalLicencas);
  const usadas = Number(lote?.licencasAtivadas || 0);
  if (!Number.isInteger(total) || total < 1 || !Number.isInteger(usadas) || usadas < 0 || usadas > total) {
    throw new functions.https.HttpsError('failed-precondition', 'Lote B2B possui cotas inválidas; operação bloqueada.');
  }
  if (usadas >= total) {
    throw new functions.https.HttpsError('resource-exhausted', 'Este lote de licenças patrocinadas já esgotou suas cotas.');
  }
  return { total, usadas };
}

function millisDataAtivacao(valor) {
  if (!valor) return null;
  if (typeof valor.toMillis === 'function') return valor.toMillis();
  if (valor instanceof Date) return valor.getTime();
  const ms = Date.parse(String(valor));
  return Number.isFinite(ms) ? ms : null;
}

function assinaturaComercialVigente(assinatura, agoraMs = Date.now()) {
  if (!assinatura || typeof assinatura !== 'object') return false;

  const planoId = String(assinatura.planoId || '').trim();
  const status = String(assinatura.status || '').trim().toLowerCase();

  if (!planoId || status !== 'ativa' || assinatura.ativa === false) {
    return false;
  }

  const dataExpiracao = assinatura.dataExpiracao;

  // Ausência de vencimento continua permitida por compatibilidade.
  if (dataExpiracao === undefined || dataExpiracao === null) {
    return true;
  }

  // Data informada precisa ser válida e futura.
  const fimAssinatura = millisDataAtivacao(dataExpiracao);

  return fimAssinatura !== null && fimAssinatura > agoraMs;
}

function validarDisponibilidadeAtivacao(dados, codigo) {
  if (!dados) throw new functions.https.HttpsError('not-found', 'Código de ativação inválido ou inexistente.');
  if (dados.status !== 'disponivel') {
    throw new functions.https.HttpsError('failed-precondition', 'Esta licença não está disponível para ativação.');
  }
  const dataExpiracao = dados.expiracaoEm || dados.dataExpiracao;
  const expira = millisDataAtivacao(dataExpiracao);
  if (dataExpiracao && expira === null) {
    throw new functions.https.HttpsError('failed-precondition', 'A validade da licença está em formato inválido.');
  }
  if (expira !== null && Date.now() > expira) {
    throw new functions.https.HttpsError('failed-precondition', 'Este link de ativação expirou.');
  }
  return true;
}

async function localizarLoteVoucher(firestoreDb, codigo, transaction) {
  const queryLotes = firestoreDb.collectionGroup('lotes_licencas').where('codigoCampanha', '==', codigo).limit(2);
  const snap = transaction ? await transaction.get(queryLotes) : await queryLotes.get();
  // Inclui lotes inativos na checagem de unicidade: um código duplicado não pode
  // ser reutilizado por outro lote apenas porque o registro original foi desativado.
  const candidatos = snap.docs;
  if (candidatos.length === 0) return null;
  if (candidatos.length !== 1) {
    throw new functions.https.HttpsError('failed-precondition', 'Código de campanha ambíguo. Contate a administração.');
  }
  const loteDoc = candidatos[0];
  const lote = loteDoc.data() || {};
  const patrocinadorId = String(lote.patrocinadorId || loteDoc.ref.parent.parent?.id || '');
  if (!patrocinadorId) throw new functions.https.HttpsError('failed-precondition', 'Lote sem patrocinador vinculado.');
  return { loteDoc, lote, patrocinadorId };
}

function validarCnpjBasico(valor) {
  const cnpj = String(valor || '').replace(/\D/g, '');
  if (!/^\d{14}$/.test(cnpj) || /^([0-9])\1{13}$/.test(cnpj)) return false;
  const calcular = (base, pesos) => {
    const soma = base.split('').reduce((total, digito, index) => total + Number(digito) * pesos[index], 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const primeiro = calcular(cnpj.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const segundo = calcular(cnpj.slice(0, 12) + primeiro, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return cnpj === cnpj.slice(0, 12) + String(primeiro) + String(segundo);
}

async function executarCadastrarPatrocinadorSuperadmin(firestoreDb, authUid, authToken, payload) {
  if (!authUid || authToken?.superadmin !== true) {
    throw new functions.https.HttpsError('permission-denied', 'Somente SuperAdmin pode cadastrar patrocinadores.');
  }

  const dados = payload || {};
  const nomeFantasia = String(dados.nomeFantasia || '').trim().slice(0, 120);
  const razaoSocial = String(dados.razaoSocial || '').trim().slice(0, 160);
  const cnpj = String(dados.cnpj || '').replace(/\D/g, '');
  const contatoNome = String(dados.contatoNome || '').trim().slice(0, 100);
  const contatoEmail = String(dados.contatoEmail || '').trim().toLowerCase().slice(0, 160);
  const contatoTelefone = String(dados.contatoTelefone || '').trim().slice(0, 40);
  const contatoCargo = String(dados.contatoCargo || 'Gestor de Trade Marketing').trim().slice(0, 100);
  const totalCotas = Number(dados.totalCotasContratadas);
  const validadeMeses = Number(dados.validadeMeses || 6);

  if (!nomeFantasia || !razaoSocial || !validarCnpjBasico(cnpj) ||
      !contatoNome || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contatoEmail) ||
      !contatoTelefone || !Number.isSafeInteger(totalCotas) || totalCotas < 1 || totalCotas > 10000 ||
      !Number.isSafeInteger(validadeMeses) || validadeMeses < 1 || validadeMeses > 36) {
    throw new functions.https.HttpsError('invalid-argument', 'Dados cadastrais, CNPJ, cotas ou validade do patrocinador são inválidos.');
  }

  const slug = nomeFantasia.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)+/g, '').slice(0, 60);
  if (!slug) throw new functions.https.HttpsError('invalid-argument', 'Nome fantasia não gera um identificador válido.');

  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const gerarToken = (tamanho) => Array.from(crypto.randomBytes(tamanho), (byte) => alfabeto[byte & 31]).join('');
  const id = `spn-${slug}-${crypto.randomBytes(5).toString('hex')}`;
  const chaveAcessoB2B = `SPN-${gerarToken(26)}`;
  const codigoVoucherInicial = `MAYA-B2B-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
  const patrocinadorRef = firestoreDb.collection('patrocinadores').doc(id);
  const cnpjQuery = firestoreDb.collection('patrocinadores').where('cnpj', '==', cnpj).limit(1);
  const loteId = `lote-${codigoVoucherInicial.toLowerCase()}`;
  const loteRef = patrocinadorRef.collection('lotes_licencas').doc(loteId);
  const expiracao = adicionarMesesSemOverflow(new Date(), validadeMeses).toISOString();

  await firestoreDb.runTransaction(async (tx) => {
    const cnpjExistente = await tx.get(cnpjQuery);
    if (!cnpjExistente.empty) {
      throw new functions.https.HttpsError('already-exists', 'Já existe um patrocinador cadastrado com este CNPJ.');
    }
    tx.create(patrocinadorRef, {
      id, cnpj, razaoSocial, nomeFantasia, slug, chaveAcessoB2B,
      logoUrl: '/images/demo/coquetel.webp',
      contatoResponsavel: { nome: contatoNome, email: contatoEmail, telefone: contatoTelefone, cargo: contatoCargo },
      ativo: true, authVersion: 0,
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    tx.create(loteRef, {
      id: loteId, patrocinadorId: id,
      nome: `Lote Contratual - ${nomeFantasia} ${new Date().getFullYear()}`,
      codigoCampanha: codigoVoucherInicial,
      totalLicencas: totalCotas, licencasAtivadas: 0,
      validadeMeses, dataExpiracao: expiracao,
      ativo: true, restaurantesVinculados: [],
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
  });

  // A chave B2B e o voucher são devolvidos uma única vez nesta resposta administrativa.
  return { id, chaveAcessoB2B, codigoVoucherInicial };
}

async function executarCriarLoteLicencasB2BSuperadmin(firestoreDb, authUid, authToken, payload) {
  if (!authUid || authToken?.superadmin !== true) {
    throw new functions.https.HttpsError('permission-denied', 'Somente SuperAdmin pode criar lotes B2B.');
  }
  const patrocinadorId = String(payload?.patrocinadorId || '').trim();
  const nome = String(payload?.nome || '').trim().slice(0, 120);
  const codigoCampanha = String(payload?.codigoCampanha || '').trim().toUpperCase();
  const totalLicencas = Number(payload?.totalLicencas);
  const validadeMeses = Number(payload?.validadeMeses);
  if (!patrocinadorId || patrocinadorId.includes('/') || !nome ||
      !/^[A-Z0-9_-]{4,100}$/.test(codigoCampanha) ||
      !Number.isSafeInteger(totalLicencas) || totalLicencas < 1 || totalLicencas > 10000 ||
      !Number.isSafeInteger(validadeMeses) || validadeMeses < 1 || validadeMeses > 36) {
    throw new functions.https.HttpsError('invalid-argument', 'Nome, campanha, cotas ou validade do lote são inválidos.');
  }
  const patrocinadorRef = firestoreDb.collection('patrocinadores').doc(patrocinadorId);
  const lotesRef = patrocinadorRef.collection('lotes_licencas');
  const duplicadoQuery = firestoreDb.collectionGroup('lotes_licencas')
    .where('codigoCampanha', '==', codigoCampanha).limit(1);
  const loteId = `lote-${codigoCampanha.toLowerCase()}-${crypto.randomBytes(6).toString('hex')}`;
  const loteRef = lotesRef.doc(loteId);
  const dataExpiracao = adicionarMesesSemOverflow(new Date(), validadeMeses).toISOString();

  await firestoreDb.runTransaction(async (tx) => {
    const [patSnap, duplicadoSnap] = await Promise.all([
      tx.get(patrocinadorRef), tx.get(duplicadoQuery),
    ]);
    if (!patSnap.exists || patSnap.data()?.ativo !== true) {
      throw new functions.https.HttpsError('failed-precondition', 'Patrocinador inexistente ou inativo.');
    }
    if (!duplicadoSnap.empty) {
      throw new functions.https.HttpsError('already-exists', 'Este código de campanha já está associado a outro lote.');
    }
    tx.create(loteRef, {
      id: loteId, patrocinadorId, nome, codigoCampanha,
      totalLicencas, licencasAtivadas: 0, validadeMeses, dataExpiracao,
      ativo: true, restaurantesVinculados: [],
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return { loteId, codigoCampanha, dataExpiracao };
}

function criarClaimsSessaoPatrocinador(patrocinadorId, patrocinadorData) {
  const versao = Number(patrocinadorData?.authVersion || 0);
  if (!Number.isSafeInteger(versao) || versao < 0) {
    throw new functions.https.HttpsError('failed-precondition', 'Versão de autenticação B2B inválida.');
  }
  return {
    role: 'sponsor',
    patrocinadorId,
    authVersion: versao,
  };
}

async function executarAutenticarPatrocinador(firestoreDb, payload, rawRequest) {
  const chave = String(payload?.chave || '').trim().toUpperCase();
  // Aceita somente chaves novas com 130 bits de entropia; credenciais legadas
  // curtas devem ser reemitidas pelo SuperAdmin antes da liberação do portal.
  if (!/^SPN-[A-HJ-NP-Z2-9]{26}$/.test(chave)) {
    throw new functions.https.HttpsError('invalid-argument', 'Chave B2B inválida ou desatualizada. Solicite uma nova credencial à administração.');
  }

  const encontrados = await firestoreDb.collection('patrocinadores')
    .where('chaveAcessoB2B', '==', chave)
    .limit(2)
    .get();
  const patrocinadorRef = encontrados.size === 1 ? encontrados.docs[0].ref : null;

  const agora = Date.now();
  const ipKey = sanitizarChave(extrairIpConviavel(rawRequest));
  const chaveHash = crypto.createHash('sha256').update(chave).digest('hex');
  const rateCollection = firestoreDb.collection('_b2b_auth_rate_limits');
  const ipRateRef = rateCollection.doc('ip_' + ipKey);
  const keyRateRef = rateCollection.doc('key_' + chaveHash);
  let patrocinadorData = null;

  await firestoreDb.runTransaction(async (tx) => {
    const [ipSnap, keySnap, sponsorSnap] = await Promise.all([
      tx.get(ipRateRef),
      tx.get(keyRateRef),
      patrocinadorRef ? tx.get(patrocinadorRef) : Promise.resolve(null),
    ]);
    const bloqueio = verificarBloqueioAtivo({
      ipData: ipSnap.exists ? ipSnap.data() : null,
      userData: keySnap.exists ? keySnap.data() : null,
      globalData: null,
      agora,
    });
    if (bloqueio.bloqueado) {
      throw new functions.https.HttpsError('resource-exhausted', bloqueio.mensagem);
    }

    const atual = sponsorSnap?.exists ? (sponsorSnap.data() || {}) : null;
    const chaveValida = Boolean(atual && atual.ativo === true && atual.chaveAcessoB2B === chave);
    if (!chaveValida) {
      const payloads = calcularPayloadsFalha({
        curIpData: ipSnap.exists ? ipSnap.data() : {},
        curUserData: keySnap.exists ? keySnap.data() : {},
        curGlobalData: {},
        agora,
      });
      tx.set(ipRateRef, payloads.ipPayload, { merge: true });
      tx.set(keyRateRef, payloads.userPayload, { merge: true });
      return;
    }

    // Preserva a janela por IP no sucesso para evitar reset de força bruta com chave conhecida.
    tx.delete(keyRateRef);
    patrocinadorData = atual;
  });

  if (!patrocinadorRef || !patrocinadorData) {
    throw new functions.https.HttpsError('unauthenticated', 'Chave B2B inválida ou não autorizada.');
  }

  // A versão acompanha o custom claim para que Rules e validação da sessão
  // rejeitem imediatamente tokens anteriores após suspensão/rotação da credencial.
  const customToken = await admin.auth().createCustomToken(
    patrocinadorRef.id,
    criarClaimsSessaoPatrocinador(patrocinadorRef.id, patrocinadorData)
  );
  return {
    customToken,
    patrocinador: {
      id: patrocinadorRef.id,
      cnpj: String(patrocinadorData.cnpj || ''),
      razaoSocial: String(patrocinadorData.razaoSocial || ''),
      nomeFantasia: String(patrocinadorData.nomeFantasia || ''),
      slug: String(patrocinadorData.slug || ''),
      // A chave nunca retorna ao cliente depois da autenticação.
      chaveAcessoB2B: '',
      logoUrl: String(patrocinadorData.logoUrl || ''),
      bannerUrl: String(patrocinadorData.bannerUrl || ''),
      corMarca: String(patrocinadorData.corMarca || ''),
      contatoResponsavel: patrocinadorData.contatoResponsavel || {},
      ativo: true,
    },
  };
}

async function executarValidarSessaoPatrocinador(firestoreDb, authContext) {
  const uid = authContext?.uid;
  const claims = authContext?.token || {};
  if (!uid || claims.role !== 'sponsor' || claims.patrocinadorId !== uid) {
    throw new functions.https.HttpsError('unauthenticated', 'Sessão B2B não autenticada.');
  }
  const snap = await firestoreDb.collection('patrocinadores').doc(uid).get();
  if (!snap.exists) throw new functions.https.HttpsError('permission-denied', 'Patrocinador não encontrado.');
  const dados = snap.data() || {};
  const versaoAtual = Number(dados.authVersion || 0);
  if (dados.ativo !== true || Number(claims.authVersion) !== versaoAtual) {
    throw new functions.https.HttpsError('permission-denied', 'Sessão B2B revogada. Autentique-se novamente com uma chave válida.');
  }
  return {
    patrocinador: {
      id: uid,
      cnpj: String(dados.cnpj || ''),
      razaoSocial: String(dados.razaoSocial || ''),
      nomeFantasia: String(dados.nomeFantasia || ''),
      slug: String(dados.slug || ''),
      chaveAcessoB2B: '',
      logoUrl: String(dados.logoUrl || ''),
      bannerUrl: String(dados.bannerUrl || ''),
      corMarca: String(dados.corMarca || ''),
      contatoResponsavel: dados.contatoResponsavel || {},
      ativo: true,
      authVersion: versaoAtual,
    },
  };
}

async function executarValidarCodigoAtivacao(firestoreDb, payload) {
  const codigo = normalizarCodigoAtivacao(payload?.codigo);
  if (!/^[A-Z0-9_-]{4,100}$/.test(codigo)) {
    throw new functions.https.HttpsError('invalid-argument', 'Código de ativação inválido.');
  }

  const concessaoRef = firestoreDb.collection('concessoes').doc(codigo);
  const arquivoRef = firestoreDb.collection('arquivo_morto_licencas').doc(codigo);
  const [concessaoSnap, arquivoSnap] = await Promise.all([
    concessaoRef.get(),
    arquivoRef.get(),
  ]);
  if (arquivoSnap.exists) {
    throw new functions.https.HttpsError('failed-precondition', 'Este código já foi consumido e está arquivado; não pode ser reutilizado como voucher.');
  }
  if (concessaoSnap.exists) {
    const dados = concessaoSnap.data() || {};
    validarDisponibilidadeAtivacao(dados, codigo);
    const limitesOriginais = dados.limites && typeof dados.limites === 'object' ? dados.limites : {};
    const limitesPublicos = {};
    for (const campo of ['maxMesas', 'maxPratos', 'maxItensMenu']) {
      const valor = Number(limitesOriginais[campo]);
      if (Number.isSafeInteger(valor) && valor >= 0 && valor <= 10000) limitesPublicos[campo] = valor;
    }
    const planoPublico = ['free', 'pro', 'enterprise'].includes(dados.plano) ? dados.plano : 'free';
    const expiracaoMs = millisDataAtivacao(dados.expiracaoEm || dados.dataExpiracao);
    return {
      valida: true,
      tipo: 'licenca',
      licenca: {
        id: codigo,
        status: 'disponivel',
        plano: planoPublico,
        limites: Object.keys(limitesPublicos).length ? limitesPublicos : null,
        // "notas", IDs internos e campos arbitrários nunca integram a resposta pública.
        responsavel: String(dados.responsavel || '').slice(0, 120),
        expiracaoEm: expiracaoMs !== null ? new Date(expiracaoMs).toISOString() : null,
      },
    };
  }

  const encontrado = await localizarLoteVoucher(firestoreDb, codigo);
  if (!encontrado) {
    throw new functions.https.HttpsError('not-found', 'Link de ativação inválido ou inexistente.');
  }
  const { loteDoc, lote, patrocinadorId } = encontrado;
  const patrocinadorSnap = await firestoreDb.collection('patrocinadores').doc(patrocinadorId).get();
  if (!patrocinadorSnap.exists || patrocinadorSnap.data()?.ativo !== true) {
    throw new functions.https.HttpsError('failed-precondition', 'Patrocinador inativo ou inexistente.');
  }
  const expiracao = millisDataAtivacao(lote.dataExpiracao);
  if (lote.dataExpiracao && expiracao === null) {
    throw new functions.https.HttpsError('failed-precondition', 'A validade da campanha está em formato inválido.');
  }
  if (expiracao !== null && Date.now() > expiracao) {
    throw new functions.https.HttpsError('failed-precondition', 'A validade desta campanha de patrocínio expirou.');
  }
  validarCotaLoteVoucher(lote);
  const pat = patrocinadorSnap.data() || {};
  return {
    valida: true,
    tipo: 'patrocinio',
    voucher: {
      lote: {
        id: loteDoc.id, patrocinadorId,
        nome: String(lote.nome || ''), codigoCampanha: codigo,
        totalLicencas: Number(lote.totalLicencas || 0),
        licencasAtivadas: Number(lote.licencasAtivadas || 0),
        validadeMeses: Number(lote.validadeMeses || 6),
        dataExpiracao: millisDataAtivacao(lote.dataExpiracao) !== null
          ? new Date(millisDataAtivacao(lote.dataExpiracao)).toISOString()
          : null,
        ativo: lote.ativo !== false,
      },
      patrocinador: {
        id: patrocinadorId, nomeFantasia: String(pat.nomeFantasia || ''),
        slug: String(pat.slug || ''), logoUrl: String(pat.logoUrl || ''),
        ativo: pat.ativo !== false,
      },
    },
    licenca: {
      id: codigo,
      status: 'disponivel',
      plano: 'pro',
      limites: { maxPratos: 60, maxItensMenu: 60, maxMesas: 30 },
      responsavel: 'Patrocinado por ' + String(pat.nomeFantasia || 'Parceiro MAYaMenu'),
      notas: 'Campanha B2B: ' + String(lote.nome || loteDoc.id),
      patrocinadorId,
      loteId: loteDoc.id,
    },
  };
}

function adicionarMesesSemOverflow(dataBase, meses) {
  const original = new Date(dataBase);
  const dia = original.getDate();
  original.setDate(1);
  original.setMonth(original.getMonth() + meses);
  const ultimoDia = new Date(original.getFullYear(), original.getMonth() + 1, 0).getDate();
  original.setDate(Math.min(dia, ultimoDia));
  return original;
}

const PLANOS_PRO_PAGAMENTO = Object.freeze({
 essencial_mensal_2026:{id:'essencial_mensal_2026',titulo:'MAYaMenu Essencial - Mensal',descricao:'Cardápio digital PWA e catálogo online.',preco:39.90,valorCentavos:3990,mesesValidade:1,periodicidade:'mensal',plano:'essencial',maxMesas:0,modulosPermitidos:['cardapio']},
 pro_mensal_2026:{id:'pro_mensal_2026',titulo:'MAYaMenu Pro - Mensal',descricao:'Operação completa do restaurante.',preco:119.90,valorCentavos:11990,mesesValidade:1,periodicidade:'mensal',plano:'pro',maxMesas:20,modulosPermitidos:['cardapio','mesas','kds','garcom','analytics','historico']},
 // IDs antigos preservados para concluir pagamentos iniciados antes da migração.
 pro_mensal:{id:'pro_mensal',titulo:'MAYaMenu PRO - Mensal (Legado)',preco:49.90,valorCentavos:4990,mesesValidade:1,periodicidade:'mensal',plano:'pro',maxMesas:20,modulosPermitidos:['cardapio','mesas','kds','garcom','analytics','historico'],legado:true},
 pro_semestral:{id:'pro_semestral',titulo:'MAYaMenu PRO - Semestral (Legado)',preco:249.00,valorCentavos:24900,mesesValidade:6,periodicidade:'semestral',plano:'pro',maxMesas:20,modulosPermitidos:['cardapio','mesas','kds','garcom','analytics','historico'],legado:true},
});

const MERCADO_PAGO_WEBHOOK_URL =
  'https://us-central1-mayaranas-8ad9f.cloudfunctions.net/mercadoPagoWebhook';

function validarAssinaturaMercadoPago({ xSignature, xRequestId, dataId, secret }) {
  if (!xSignature || !xRequestId || !dataId || !secret) return false;
  const partes = {};
  for (const parte of String(xSignature).split(',')) {
    const [chave, valor] = parte.split('=', 2);
    if (chave && valor) partes[chave.trim()] = valor.trim();
  }
  if (!partes.ts || !partes.v1 || !/^[a-f0-9]{64}$/i.test(partes.v1)) return false;
  const timestampInformado = Number(partes.ts);
  if (!Number.isFinite(timestampInformado) || timestampInformado <= 0) return false;
  // O Mercado Pago documenta exemplos em segundos e milissegundos; aceita ambos.
  const timestampMs = timestampInformado > 1e12 ? timestampInformado : timestampInformado * 1000;
  const toleranciaMs = 5 * 60 * 1000;
  if (Math.abs(Date.now() - timestampMs) > toleranciaMs) return false;

  const manifest = 'id:' + String(dataId).toLowerCase() +
    ';request-id:' + String(xRequestId) + ';ts:' + partes.ts + ';';
  const esperado = crypto.createHmac('sha256', secret).update(manifest).digest();
  const recebido = Buffer.from(partes.v1, 'hex');
  return recebido.length === esperado.length && crypto.timingSafeEqual(esperado, recebido);
}

function validarPagamentoPro(attempt, payment) {
  if (!attempt || !payment) return 'Tentativa ou pagamento ausente.';
  if (payment.status !== 'approved') return 'Pagamento ainda não aprovado.';
  if (String(payment.external_reference || '') !== String(attempt.attemptId || '')) {
    return 'Referência externa do pagamento não corresponde à tentativa.';
  }
  if (String(payment.currency_id || '').toUpperCase() !== 'BRL' ||
      String(attempt.currency || '').toUpperCase() !== 'BRL') {
    return 'Moeda do pagamento inválida.';
  }
  const valorCentavos = Math.round(Number(payment.transaction_amount) * 100);
  if (!Number.isSafeInteger(valorCentavos) || valorCentavos !== Number(attempt.valorCentavos)) {
    return 'Valor pago não corresponde ao preço contratado.';
  }
  if (Math.round(Number(payment.transaction_amount_refunded || 0) * 100) > 0) {
    return 'Pagamento possui estorno parcial e não pode ativar a assinatura.';
  }
  if (typeof payment.live_mode !== 'boolean' || payment.live_mode !== (attempt.liveMode === true)) {
    return 'Ambiente do pagamento não corresponde ao ambiente do checkout.';
  }
  if (!attempt.collectorId) {
    return 'Tentativa sem identificação da conta recebedora do checkout.';
  }
  if (String(payment.collector_id || '') !== String(attempt.collectorId)) {
    return 'Conta recebedora do pagamento não corresponde à preferência criada.';
  }
  if (!payment.date_approved || !Number.isFinite(Date.parse(payment.date_approved))) {
    return 'Pagamento aprovado sem data de aprovação válida.';
  }
  if (attempt.expiraEm) {
    const expiraEm = typeof attempt.expiraEm.toDate === 'function'
      ? attempt.expiraEm.toDate()
      : new Date(attempt.expiraEm);
    if (Number.isFinite(expiraEm.getTime()) && Date.parse(payment.date_approved) > expiraEm.getTime()) {
      return 'Pagamento aprovado após a expiração da tentativa.';
    }
  }
  return null;
}

async function consultarPagamentoMercadoPagoServidor(paymentId, token) {
  if (!/^\d{1,30}$/.test(String(paymentId || ''))) return null;
  const response = await fetch(
    'https://api.mercadopago.com/v1/payments/' + encodeURIComponent(String(paymentId)),
    { headers: { Authorization: 'Bearer ' + token } }
  );
  if (!response.ok) {
    if (response.status === 404) return null;
    throw new Error('Falha ao consultar pagamento no Mercado Pago: HTTP ' + response.status);
  }
  return response.json();
}

async function marcarTentativaPagamentoRevisao(firestoreDb, attemptId, paymentId, motivo) {
  const attemptRef = firestoreDb.collection('pagamentos_pro').doc(attemptId);
  await firestoreDb.runTransaction(async (tx) => {
    const snap = await tx.get(attemptRef);
    if (!snap.exists) return;
    const atual = snap.data() || {};
    if (atual.status === 'approved') return;
    tx.update(attemptRef, {
      status: 'review_required',
      paymentId: paymentId ? String(paymentId) : (atual.paymentId || null),
      motivoRevisao: String(motivo || 'Falha de validação financeira').slice(0, 240),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
}

async function executarProcessarPagamentoProAprovado(firestoreDb, attemptId, payment) {
  const paymentId = String(payment?.id || '');
  if (!/^[0-9]{1,30}$/.test(paymentId)) {
    throw new functions.https.HttpsError('invalid-argument', 'Identificador de pagamento inválido.');
  }
  if (!/^[a-f0-9-]{36}$/i.test(String(attemptId || ''))) {
    throw new functions.https.HttpsError('invalid-argument', 'Identificador da tentativa inválido.');
  }

  const attemptRef = firestoreDb.collection('pagamentos_pro').doc(attemptId);
  const ledgerRef = firestoreDb.collection('pagamentos_pro_processados').doc(paymentId);
  let resultado = null;

  await firestoreDb.runTransaction(async (tx) => {
    const [attemptSnap, ledgerSnap] = await Promise.all([
      tx.get(attemptRef),
      tx.get(ledgerRef),
    ]);
    if (!attemptSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Tentativa de pagamento não encontrada.');
    }
    const attempt = attemptSnap.data() || {};
    const erroValidacao = validarPagamentoPro({ ...attempt, attemptId: attemptSnap.id }, payment);
    if (erroValidacao) {
      throw new functions.https.HttpsError('failed-precondition', erroValidacao);
    }

    if (ledgerSnap.exists) {
      const ledger = ledgerSnap.data() || {};
      if (ledger.attemptId === attemptId) {
        resultado = ledger.status === 'approved'
          ? {
              sucesso: true,
              status: 'approved',
              idempotente: true,
              novaDataExpiracao: ledger.novaDataExpiracao,
            }
          : {
              sucesso: false,
              status: String(ledger.status || 'review_required'),
              idempotente: true,
            };
        return;
      }
      throw new functions.https.HttpsError('already-exists', 'Este pagamento já foi utilizado em outra tentativa.');
    }

    if (attempt.status === 'approved') {
      if (String(attempt.paymentId || '') === paymentId) {
        resultado = {
          sucesso: true,
          status: 'approved',
          idempotente: true,
          novaDataExpiracao: attempt.novaDataExpiracao,
        };
        return;
      }
      throw new functions.https.HttpsError('already-exists', 'Esta tentativa já foi liquidada por outro pagamento.');
    }
    if (attempt.status !== 'pending') {
      throw new functions.https.HttpsError('failed-precondition', 'A tentativa de pagamento não está pendente.');
    }

    const restauranteId = String(attempt.restauranteId || '');
    const restRef = firestoreDb.collection('restaurantes').doc(restauranteId);
    const restSnap = await tx.get(restRef);
    if (!restSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Restaurante associado ao pagamento não encontrado.');
    }
    const restData = restSnap.data() || {};
    if (restData.ownerId !== attempt.ownerUid) {
      throw new functions.https.HttpsError('permission-denied', 'Titularidade do restaurante mudou após a criação do checkout.');
    }
    if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
      throw new functions.https.HttpsError('failed-precondition', 'Restaurante suspenso; o pagamento exige revisão administrativa.');
    }

    const plano = PLANOS_PRO_PAGAMENTO[attempt.planoId];
    if (!plano || Number(attempt.valorCentavos) !== plano.valorCentavos) {
      throw new functions.https.HttpsError('failed-precondition', 'Plano ou preço da tentativa inválido.');
    }

    const agora = new Date();
    const planoAssinaturaAtual = String(restData.assinatura?.planoId || '').toLowerCase();
    const assinaturaAtualEhPro = planoAssinaturaAtual.includes('pro') || planoAssinaturaAtual.includes('patrocinado');
    const expiracoesProVigentes = plano.plano === 'pro'
      ? [assinaturaAtualEhPro ? restData.assinatura?.dataExpiracao : null, restData.patrocinio?.dataExpiracao]
          .map(millisDataAtivacao)
          .filter((timestamp) => timestamp !== null && timestamp > agora.getTime())
      : [];
    // Essencial inicia sua própria vigência; Pro só estende direito Pro pago ou patrocinado ainda ativo.
    const dataBase = expiracoesProVigentes.length ? new Date(Math.max(...expiracoesProVigentes)) : agora;
    const novaDataExpiracao = adicionarMesesSemOverflow(dataBase, plano.mesesValidade).toISOString();
    const valorPago = Number(payment.transaction_amount);
    const metodoPagamento = String(payment.payment_type_id || payment.payment_method_id || 'mercadopago');

    const assinatura = {
      ativa: true,
      provedor: 'mercadopago',
      planoId: plano.id,
      planoTitulo: plano.titulo,
      apelido: plano.titulo,
      versao: '1.0.0',
      valorPago,
      valorContratado: valorPago,
      paymentId,
      metodoPagamento,
      mesesAdicionados: plano.mesesValidade,
      periodicidade: plano.periodicidade || (plano.mesesValidade === 6 ? 'semestral' : 'mensal'),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      contratadoEm: payment.date_approved,
      dataExpiracao: novaDataExpiracao,
      limites: {
        maxMesas: Number(plano.maxMesas ?? 20),
        maxItensMenu: 9999,
        modulosPermitidos: Array.isArray(plano.modulosPermitidos) ? plano.modulosPermitidos : ['cardapio', 'mesas', 'kds', 'garcom', 'analytics', 'historico'],
      },
      garantiaAcordo: 'inalteravel',
      status: 'ativa',
    };

    tx.update(restRef, {
      plano: plano.plano || 'pro',
      planoAdminOverride: admin.firestore.FieldValue.delete(),
      maxMesas: Number(plano.maxMesas ?? 20),
      maxPratos: 9999,
      maxItensMenu: 9999,
      assinatura,
      revisaoFinanceira: admin.firestore.FieldValue.delete(),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    tx.update(attemptRef, {
      status: 'approved',
      paymentId,
      paymentTypeId: metodoPagamento,
      valorPago,
      aprovadoEm: payment.date_approved,
      novaDataExpiracao,
      processadoEm: admin.firestore.FieldValue.serverTimestamp(),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    tx.create(ledgerRef, {
      paymentId,
      attemptId,
      ownerUid: attempt.ownerUid,
      restauranteId,
      planoId: plano.id,
      valorCentavos: plano.valorCentavos,
      currency: 'BRL',
      liveMode: attempt.liveMode === true,
      status: 'approved',
      novaDataExpiracao,
      previousState: {
        plano: restData.plano || 'free',
        planoAdminOverride: restData.planoAdminOverride || null,
        maxMesas: restData.maxMesas ?? null,
        maxPratos: restData.maxPratos ?? null,
        maxItensMenu: restData.maxItensMenu ?? null,
        assinatura: restData.assinatura || null,
        licencaPlano: restData.licenca?.plano || null,
        patrocinioAtivo: restData.patrocinio?.ativo === true,
        patrocinioDataExpiracao: restData.patrocinio?.dataExpiracao || null,
        revisaoFinanceira: restData.revisaoFinanceira || null,
      },
      processadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    resultado = { sucesso: true, status: 'approved', idempotente: false, novaDataExpiracao };
  });

  return resultado;
}

async function limitarCriacaoPreferenciaPro(firestoreDb, authUid) {
  const rateRef = firestoreDb.collection('pagamentos_pro_rate_limits').doc(authUid);
  await firestoreDb.runTransaction(async (tx) => {
    const snap = await tx.get(rateRef);
    const atual = snap.exists ? snap.data() || {} : {};
    const agora = Date.now();
    const inicioJanela = Number(atual.inicioJanela || 0);
    const dentroJanela = inicioJanela > 0 && agora - inicioJanela < 10 * 60 * 1000;
    const tentativas = dentroJanela ? Number(atual.tentativas || 0) : 0;
    if (tentativas >= 3) {
      throw new functions.https.HttpsError('resource-exhausted', 'Muitas tentativas de checkout. Aguarde alguns minutos.');
    }
    tx.set(rateRef, {
      inicioJanela: dentroJanela ? inicioJanela : agora,
      tentativas: tentativas + 1,
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  });
}

async function executarProcessarEstornoPagamentoPro(firestoreDb, attemptId, payment) {
  const paymentId = String(payment?.id || '');
  const statusGateway = String(payment?.status || '');
  const valorEstornadoCentavos = Math.round(Number(payment?.transaction_amount_refunded || 0) * 100);
  const valorTransacaoCentavos = Math.round(Number(payment?.transaction_amount) * 100);
  const statusEstorno = statusGateway === 'charged_back'
    ? 'charged_back'
    : (statusGateway === 'refunded'
      ? 'refunded'
      : (statusGateway === 'cancelled' ? 'cancelled' : 'partial_refund'));

  if (!/^[0-9]{1,30}$/.test(paymentId) ||
      !/^[a-f0-9-]{36}$/i.test(String(attemptId || '')) ||
      !Number.isSafeInteger(valorTransacaoCentavos) || valorTransacaoCentavos < 1 ||
      !Number.isSafeInteger(valorEstornadoCentavos) || valorEstornadoCentavos < 0 ||
      valorEstornadoCentavos > valorTransacaoCentavos ||
      !['refunded', 'charged_back', 'cancelled'].includes(statusGateway) && valorEstornadoCentavos <= 0) {
    throw new functions.https.HttpsError('invalid-argument', 'Notificação de estorno inválida.');
  }

  const attemptRef = firestoreDb.collection('pagamentos_pro').doc(attemptId);
  const ledgerRef = firestoreDb.collection('pagamentos_pro_processados').doc(paymentId);
  let resultado = { processado: false, idempotente: false };

  await firestoreDb.runTransaction(async (tx) => {
    const [attemptSnap, ledgerSnap] = await Promise.all([
      tx.get(attemptRef),
      tx.get(ledgerRef),
    ]);
    if (!attemptSnap.exists) return;
    const attempt = attemptSnap.data() || {};
    if (String(attempt.attemptId || attemptSnap.id) !== attemptId ||
        String(payment.external_reference || '') !== attemptId) {
      throw new functions.https.HttpsError('failed-precondition', 'Referência da tentativa não confere.');
    }
    if (String(payment.currency_id || '').toUpperCase() !== 'BRL' ||
        Math.round(Number(payment.transaction_amount) * 100) !== Number(attempt.valorCentavos) ||
        payment.live_mode !== (attempt.liveMode === true) ||
        (attempt.collectorId && String(payment.collector_id || '') !== String(attempt.collectorId))) {
      throw new functions.https.HttpsError('failed-precondition', 'Dados do pagamento/estorno não correspondem à cobrança original.');
    }
    if (ledgerSnap.exists && ledgerSnap.data()?.attemptId !== attemptId) {
      throw new functions.https.HttpsError('already-exists', 'Pagamento associado a outra tentativa.');
    }

    const ledger = ledgerSnap.exists ? ledgerSnap.data() || {} : {};

    // Eventos atrasados de estorno parcial nunca podem reabrir uma liquidação final.
    if (['refunded', 'charged_back', 'cancelled'].includes(String(attempt.status || ''))) {
      resultado = { processado: true, idempotente: true, status: String(attempt.status) };
      return;
    }

    // Estorno parcial não equivale a chargeback/estorno integral: exige revisão,
    // preserva a assinatura e nunca restaura automaticamente o estado anterior.
    if (statusEstorno === 'partial_refund') {
      if (attempt.status === 'review_required' &&
          attempt.statusEstorno === 'partial_refund' &&
          Number(attempt.valorEstornadoCentavos || 0) >= valorEstornadoCentavos &&
          (!ledgerSnap.exists || ledger.status === 'partial_refund_review')) {
        resultado = { processado: true, idempotente: true, status: 'partial_refund_review' };
        return;
      }
      tx.update(attemptRef, {
        status: 'review_required',
        statusEstorno: 'partial_refund',
        paymentId,
        valorEstornadoCentavos,
        motivoRevisao: 'Estorno parcial recebido; requer decisão administrativa sem revogação automática da assinatura.',
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
      if (ledgerSnap.exists) {
        tx.update(ledgerRef, {
          status: 'partial_refund_review',
          valorEstornadoCentavos,
          estornoParcialEm: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
      resultado = { processado: true, idempotente: false, status: 'partial_refund_review', revisaoNecessaria: true };
      return;
    }
    if (ledger.status === statusEstorno && attempt.status === statusEstorno &&
        Number(ledger.valorEstornadoCentavos || 0) >= valorEstornadoCentavos) {
      resultado = { processado: true, idempotente: true, status: statusEstorno };
      return;
    }

    // Antes de restaurar o snapshot, confirma se a assinatura anterior ainda
    // corresponde a um pagamento aprovado. Um pagamento antigo pode ter sido estornado
    // depois da contratação de uma assinatura mais nova.
    const paymentIdAnterior = String(ledger.previousState?.assinatura?.paymentId || '');
    let previousPaymentLedgerSnap = null;
    if (paymentIdAnterior && paymentIdAnterior !== paymentId) {
      previousPaymentLedgerSnap = await tx.get(
        firestoreDb.collection('pagamentos_pro_processados').doc(paymentIdAnterior)
      );
    }

    let restRef = null;
    let restSnap = null;
    if (ledgerSnap.exists && ledger.restauranteId) {
      restRef = firestoreDb.collection('restaurantes').doc(String(ledger.restauranteId));
      restSnap = await tx.get(restRef);
    }

    tx.update(attemptRef, {
      status: statusEstorno,
      estornadoEm: admin.firestore.FieldValue.serverTimestamp(),
      valorEstornadoCentavos,
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });

    if (ledgerSnap.exists) {
      tx.update(ledgerRef, {
        status: statusEstorno,
        valorEstornadoCentavos,
        estornadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    }

    if (restRef && restSnap?.exists) {
      const restData = restSnap.data() || {};
      const assinaturaAtual = restData.assinatura || {};
      const patch = {
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
        ultimoEstornoPagamentoId: paymentId,
      };

      const paymentIdAtual = String(assinaturaAtual.paymentId || '');
      // IDs vazios não identificam uma assinatura: sem pagamento anterior registrado,
      // um benefício B2B recém-ativado nunca pode ser confundido com o estado pré-pagamento.
      const estadoCorrespondeAoPagamento = paymentIdAtual === paymentId ||
        (Boolean(paymentIdAnterior) && paymentIdAtual === paymentIdAnterior);

      if (ledger.previousState && estadoCorrespondeAoPagamento) {
        const anterior = ledger.previousState;
        const assinaturaAnterior = anterior.assinatura;
        const statusPagamentoAnterior = previousPaymentLedgerSnap?.exists
          ? String(previousPaymentLedgerSnap.data()?.status || '')
          : '';
        const pagamentoAnteriorConfirmado = !paymentIdAnterior ||
          statusPagamentoAnterior === 'approved' ||
          (statusPagamentoAnterior === 'partial_refund_review');
        const expiracaoAssinaturaRaw = assinaturaAnterior?.dataExpiracao;
        const expiracaoAssinatura = expiracaoAssinaturaRaw
          ? (typeof expiracaoAssinaturaRaw.toDate === 'function'
            ? expiracaoAssinaturaRaw.toDate()
            : new Date(expiracaoAssinaturaRaw))
          : null;
        const assinaturaAnteriorAtiva = pagamentoAnteriorConfirmado &&
          (
            assinaturaAnterior?.ativa === true ||
            (
              assinaturaAnterior?.planoId === 'plan_b2b_patrocinado_v1' &&
              assinaturaAnterior?.periodicidade === 'patrocinado' &&
              assinaturaAnterior?.status === 'ativa'
            )
          ) &&
          expiracaoAssinatura && Number.isFinite(expiracaoAssinatura.getTime()) &&
          expiracaoAssinatura > new Date();
        const patrocinioAnteriorRaw = anterior.patrocinioDataExpiracao;
        const patrocinioAnteriorExpira = patrocinioAnteriorRaw
          ? (typeof patrocinioAnteriorRaw.toDate === 'function'
            ? patrocinioAnteriorRaw.toDate()
            : new Date(patrocinioAnteriorRaw))
          : null;
        const patrocinioAnteriorAtivo = anterior.patrocinioAtivo === true &&
          patrocinioAnteriorExpira && Number.isFinite(patrocinioAnteriorExpira.getTime()) &&
          patrocinioAnteriorExpira > new Date();
        const planoAnteriorSemAssinatura = !assinaturaAnteriorAtiva &&
          (anterior.licencaPlano === 'pro' || patrocinioAnteriorAtivo ||
            (!assinaturaAnterior && anterior.plano === 'pro'));
        const planoRestaurado = assinaturaAnteriorAtiva || planoAnteriorSemAssinatura ? 'pro' : 'free';
        patch.plano = assinaturaAnteriorAtiva
          ? (anterior.plano || 'pro')
          : (planoAnteriorSemAssinatura ? (anterior.plano || 'pro') : 'free');
        patch.planoAdminOverride = anterior.planoAdminOverride || admin.firestore.FieldValue.delete();
        patch.maxMesas = assinaturaAnteriorAtiva
          ? (anterior.maxMesas ?? 30)
          : (planoRestaurado === 'pro' ? (anterior.maxMesas ?? 20) : (anterior.maxMesas ?? 5));
        patch.maxPratos = assinaturaAnteriorAtiva
          ? (anterior.maxPratos ?? 60)
          : (planoRestaurado === 'pro' ? (anterior.maxPratos ?? 9999) : (anterior.maxPratos ?? 9999));
        patch.maxItensMenu = assinaturaAnteriorAtiva
          ? (anterior.maxItensMenu ?? 60)
          : (planoRestaurado === 'pro' ? (anterior.maxItensMenu ?? 9999) : (anterior.maxItensMenu ?? 9999));
        patch.assinatura = assinaturaAnteriorAtiva
          ? assinaturaAnterior
          : admin.firestore.FieldValue.delete();
        patch.revisaoFinanceira = anterior.revisaoFinanceira || admin.firestore.FieldValue.delete();
      } else {
        // Estorno fora de ordem: preserva integralmente a assinatura mais recente.
        // A equipe administrativa decide se há algum ajuste financeiro adicional.
        patch.revisaoFinanceira = {
          status: 'revisao_financeira',
          paymentId,
          motivo: 'Estorno de pagamento anterior à assinatura atualmente ativa.',
          criadoEm: admin.firestore.FieldValue.serverTimestamp(),
          assinaturaAtualPaymentId: paymentIdAtual || null,
        };
      }
      tx.update(restRef, patch);
    }

    resultado = { processado: true, idempotente: false, status: statusEstorno };
  });

  return resultado;
}

async function executarCriarPreferenciaProBackend(firestoreDb, auth, payload) {
  const authUid = auth?.uid;
  if (!authUid) throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  const provedorAuth = auth?.token?.firebase?.sign_in_provider;
  if (!provedorAuth || provedorAuth === 'anonymous' ||
      auth?.token?.role === 'sponsor' || typeof auth?.token?.patrocinadorId === 'string') {
    throw new functions.https.HttpsError('unauthenticated', 'Entre com a conta permanente do titular para contratar o plano.');
  }

  const restauranteId = String(payload?.restauranteId || '').trim();
  const planoId = String(payload?.planoId || '');
  const plano = PLANOS_PRO_PAGAMENTO[planoId];
  if (!restauranteId || !plano || plano.legado === true) {
    throw new functions.https.HttpsError('invalid-argument', 'Restaurante ou plano inválido ou indisponível para novas contratações.');
  }

  const restRef = firestoreDb.collection('restaurantes').doc(restauranteId);
  const restSnap = await restRef.get();
  if (!restSnap.exists) throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  const restData = restSnap.data() || {};
  if (restData.ownerId !== authUid) {
    throw new functions.https.HttpsError('permission-denied', 'Somente o titular pode contratar um plano MAYaMenu.');
  }
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError('failed-precondition', 'Restaurante suspenso; checkout indisponível.');
  }

  const liveModeRaw = String(process.env.MERCADO_PAGO_LIVE_MODE || '').trim().toLowerCase();
  if (liveModeRaw !== 'true' && liveModeRaw !== 'false') {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'MERCADO_PAGO_LIVE_MODE deve ser configurado explicitamente como true ou false.'
    );
  }
  const liveMode = liveModeRaw === 'true';

  const token = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim();
  if (!token) {
    throw new functions.https.HttpsError('failed-precondition', 'MERCADO_PAGO_ACCESS_TOKEN não configurado no Secret Manager das Cloud Functions.');
  }
  await limitarCriacaoPreferenciaPro(firestoreDb, authUid);
  const appUrlConfigurada = process.env.MAYAMENU_APP_URL?.trim();
  if (!appUrlConfigurada) {
    throw new functions.https.HttpsError('failed-precondition', 'MAYAMENU_APP_URL precisa ser configurada nas variáveis do Functions.');
  }
  let baseUrl;
  try {
    const appUrl = new URL(appUrlConfigurada);
    if (appUrl.protocol !== 'https:' || appUrl.username || appUrl.password) {
      throw new Error('URL pública deve usar HTTPS e não conter credenciais.');
    }
    baseUrl = appUrl.origin;
  } catch {
    throw new functions.https.HttpsError('failed-precondition', 'MAYAMENU_APP_URL inválida; configure a URL HTTPS oficial.');
  }
  const attemptId = crypto.randomUUID();
  const attemptRef = firestoreDb.collection('pagamentos_pro').doc(attemptId);
  const agora = Date.now();
  await attemptRef.create({
    attemptId,
    ownerUid: authUid,
    restauranteId,
    planoId: plano.id,
    valorCentavos: plano.valorCentavos,
    currency: 'BRL',
    liveMode,
    status: 'creating',
    criadoEm: admin.firestore.FieldValue.serverTimestamp(),
    expiraEm: new Date(agora + 72 * 60 * 60 * 1000),
  });

  const notificationUrl = MERCADO_PAGO_WEBHOOK_URL;
  const preferencePayload = {
    items: [{
      id: plano.id,
      title: plano.titulo,
      description: plano.descricao || ('Assinatura ' + plano.titulo + '.'),
      quantity: 1,
      currency_id: 'BRL',
      unit_price: plano.preco,
    }],
    payer: {
      email: auth?.token?.email || restData.email || 'lojista@mayamenu.com.br',
      name: String(restData.nome || 'Lojista MAYaMenu').slice(0, 120),
    },
    external_reference: attemptId,
    metadata: { attemptId, restauranteId, planoId: plano.id },
    back_urls: {
      success: baseUrl + '/admin?status_pagamento=sucesso&attempt=' + encodeURIComponent(attemptId),
      failure: baseUrl + '/admin?status_pagamento=falha&attempt=' + encodeURIComponent(attemptId),
      pending: baseUrl + '/admin?status_pagamento=pendente&attempt=' + encodeURIComponent(attemptId),
    },
    auto_return: 'approved',
    statement_descriptor: 'MAYAMENU',
    payment_methods: { installments: 12 },
    expires: true,
    expiration_date_from: new Date(agora).toISOString(),
    expiration_date_to: new Date(agora + 72 * 60 * 60 * 1000).toISOString(),
    notification_url: notificationUrl,
  };

  try {
    const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify(preferencePayload),
    });
    if (!response.ok) {
      const errorBody = await response.text();
      console.error('[MercadoPago] Falha ao criar preferência:', response.status, errorBody.slice(0, 1000));
      await attemptRef.update({
        status: 'failed',
        falhaCodigo: 'preference_creation_failed',
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
      throw new functions.https.HttpsError('unavailable', 'Não foi possível iniciar o checkout do Mercado Pago.');
    }

    const preference = await response.json();
    const initPoint = liveMode
      ? preference.init_point
      : (preference.sandbox_init_point || preference.init_point);
    const collectorId = String(preference.collector_id ?? '').trim();
    if (!preference.id || !initPoint || !collectorId) {
      await attemptRef.update({
        status: 'failed',
        falhaCodigo: 'invalid_preference_response',
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
      throw new functions.https.HttpsError(
        'internal',
        'Resposta inválida do Mercado Pago: preferência, URL ou conta recebedora ausente.'
      );
    }

    await attemptRef.update({
      status: 'pending',
      preferenceId: String(preference.id),
      collectorId,
      initPoint,
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    return {
      sucesso: true,
      attemptId,
      preferenceId: String(preference.id),
      initPoint,
      sandboxInitPoint: preference.sandbox_init_point || null,
    };
  } catch (error) {
    const current = await attemptRef.get();
    if (current.exists && current.data()?.status === 'creating') {
      await attemptRef.update({
        status: 'failed',
        falhaCodigo: 'preference_creation_exception',
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
    if (error instanceof functions.https.HttpsError) throw error;
    console.error('[MercadoPago] Erro ao criar preferência:', error);
    throw new functions.https.HttpsError('unavailable', 'Serviço de pagamento temporariamente indisponível.');
  }
}

async function limitarConfirmacaoPagamentoPro(firestoreDb, authUid) {
  const rateRef = firestoreDb.collection('pagamentos_pro_confirm_rate_limits').doc(authUid);
  await firestoreDb.runTransaction(async (tx) => {
    const snap = await tx.get(rateRef);
    const atual = snap.exists ? snap.data() || {} : {};
    const agora = Date.now();
    const inicioJanela = Number(atual.inicioJanela || 0);
    const dentroJanela = inicioJanela > 0 && agora - inicioJanela < 10 * 60 * 1000;
    const tentativas = dentroJanela ? Number(atual.tentativas || 0) : 0;
    if (tentativas >= 20) {
      throw new functions.https.HttpsError(
        'resource-exhausted',
        'Muitas consultas de confirmação de pagamento. Aguarde alguns minutos.'
      );
    }
    tx.set(
      rateRef,
      {
        inicioJanela: dentroJanela ? inicioJanela : agora,
        tentativas: tentativas + 1,
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });
}

async function executarConfirmarPagamentoProBackend(firestoreDb, auth, payload) {
  const authUid = auth?.uid;
  if (!authUid) throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  const provedorAuth = auth?.token?.firebase?.sign_in_provider;
  if (!provedorAuth || provedorAuth === 'anonymous' ||
      auth?.token?.role === 'sponsor' || typeof auth?.token?.patrocinadorId === 'string') {
    throw new functions.https.HttpsError('unauthenticated', 'Entre com a conta permanente do titular para confirmar o pagamento.');
  }

  const attemptId = String(payload?.attemptId || '');
  if (!/^[a-f0-9-]{36}$/i.test(attemptId)) {
    throw new functions.https.HttpsError('invalid-argument', 'Tentativa de pagamento inválida.');
  }
  await limitarConfirmacaoPagamentoPro(firestoreDb, authUid);

  const attemptRef = firestoreDb.collection('pagamentos_pro').doc(attemptId);
  const attemptSnap = await attemptRef.get();
  if (!attemptSnap.exists) throw new functions.https.HttpsError('not-found', 'Tentativa de pagamento não encontrada.');
  const attempt = attemptSnap.data() || {};
  if (attempt.ownerUid !== authUid) {
    throw new functions.https.HttpsError('permission-denied', 'Esta tentativa de pagamento não pertence à sua conta.');
  }
  if (attempt.status === 'approved' && !payload?.paymentId) {
    return { sucesso: true, status: 'approved', idempotente: true, novaDataExpiracao: attempt.novaDataExpiracao };
  }
  if (attempt.status !== 'pending' && attempt.status !== 'approved') {
    return { sucesso: false, status: String(attempt.status || 'unknown') };
  }

  const token = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim();
  if (!token) throw new functions.https.HttpsError('failed-precondition', 'Mercado Pago indisponível no servidor.');
  const paymentId = String(payload?.paymentId || attempt.paymentId || '');
  if (!paymentId) return { sucesso: false, status: 'pending' };
  const payment = await consultarPagamentoMercadoPagoServidor(paymentId, token);
  if (!payment) return { sucesso: false, status: 'pending' };

  // Se o paymentId informado pelo cliente pertence a outra tentativa (external_reference divergente),
  // nunca envenena attempt.status para review_required nem aplica estorno de outro pagamento.
  const externalRef = String(payment.external_reference || '');
  if (externalRef !== attemptId) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'O pagamento informado não corresponde a esta tentativa de assinatura.'
    );
  }

  const valorEstornadoCentavos = Math.round(Number(payment.transaction_amount_refunded || 0) * 100);
  if (['refunded', 'charged_back', 'cancelled'].includes(String(payment.status)) || valorEstornadoCentavos > 0) {
    const estorno = await executarProcessarEstornoPagamentoPro(firestoreDb, attemptId, payment);
    return { sucesso: false, status: estorno.status || String(payment.status || 'refunded'), idempotente: estorno.idempotente };
  }
  if (payment.status !== 'approved') {
    return { sucesso: false, status: String(payment.status || 'pending') };
  }
  const erroValidacao = validarPagamentoPro({ ...attempt, attemptId }, payment);
  if (erroValidacao) {
    throw new functions.https.HttpsError('failed-precondition', erroValidacao);
  }
  return await executarProcessarPagamentoProAprovado(firestoreDb, attemptId, payment);
}

async function executarMercadoPagoWebhook(firestoreDb, req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ status: 'method_not_allowed' });
    return;
  }
  const token = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim();
  const secret = process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim();
  if (!token || !secret) {
    console.error('[MercadoPago Webhook] Secrets ausentes no Secret Manager.');
    res.status(503).json({ status: 'payment_service_not_configured' });
    return;
  }

  const queryDataId = req.query?.['data.id'] || req.query?.data_id;
  const bodyDataId = req.body?.data?.id;
  const dataId = String(queryDataId || bodyDataId || '');
  const tipo = String(req.query?.type || req.body?.type || req.body?.topic || '');
  if (tipo !== 'payment') {
    res.status(200).json({ status: 'ignored_non_payment_event' });
    return;
  }
  if (!dataId) {
    res.status(200).json({ status: 'ignored_without_payment_id' });
    return;
  }

  const xSignature = req.get('x-signature') || req.headers?.['x-signature'];
  const xRequestId = req.get('x-request-id') || req.headers?.['x-request-id'];
  if (!validarAssinaturaMercadoPago({ xSignature, xRequestId, dataId, secret })) {
    res.status(401).json({ status: 'invalid_signature' });
    return;
  }

  try {
    const payment = await consultarPagamentoMercadoPagoServidor(dataId, token);
    if (!payment) {
      // Um 404 transitório no recurso do PSP não deve descartar a notificação.
      res.status(502).json({ status: 'payment_not_yet_available' });
      return;
    }
      const attemptId = String(payment.external_reference || '');
    const valorEstornadoCentavos = Math.round(Number(payment.transaction_amount_refunded || 0) * 100);
    if (['refunded', 'charged_back', 'cancelled'].includes(String(payment.status)) || valorEstornadoCentavos > 0) {
      if (!/^[a-f0-9-]{36}$/i.test(attemptId)) {
        res.status(200).json({ status: 'ignored_refund_reference' });
        return;
      }
      const estorno = await executarProcessarEstornoPagamentoPro(firestoreDb, attemptId, payment);
      const statusResposta = estorno.status === 'partial_refund_review'
        ? (estorno.idempotente ? 'partial_refund_review_already_recorded' : 'partial_refund_review_required')
        : (estorno.idempotente ? 'refund_already_processed' : 'refund_processed');
      res.status(200).json({ status: statusResposta });
      return;
    }
    if (payment.status !== 'approved') {
      res.status(200).json({ status: 'payment_not_approved' });
      return;
    }
    if (!/^[a-f0-9-]{36}$/i.test(attemptId)) {
      res.status(200).json({ status: 'ignored_external_reference' });
      return;
    }
    const attemptSnap = await firestoreDb.collection('pagamentos_pro').doc(attemptId).get();
    if (!attemptSnap.exists) {
      res.status(200).json({ status: 'ignored_unknown_attempt' });
      return;
    }
    const attemptData = attemptSnap.data() || {};
    if (attemptData.status !== 'pending' && attemptData.status !== 'approved') {
      res.status(200).json({ status: 'ignored_attempt_state' });
      return;
    }
    const erroValidacao = validarPagamentoPro(
      { ...attemptData, attemptId },
      payment
    );
    if (erroValidacao) {
      console.error('[MercadoPago Webhook] Pagamento exige revisão:', erroValidacao, payment.id);
      await marcarTentativaPagamentoRevisao(firestoreDb, attemptId, payment.id, erroValidacao);
      res.status(200).json({ status: 'payment_validation_review_required' });
      return;
    }
    try {
      const resultado = await executarProcessarPagamentoProAprovado(firestoreDb, attemptId, payment);
      res.status(200).json({ status: resultado?.idempotente ? 'already_processed' : 'processed' });
    } catch (error) {
      if (error instanceof functions.https.HttpsError &&
          ['failed-precondition', 'permission-denied', 'already-exists'].includes(error.code)) {
        await marcarTentativaPagamentoRevisao(firestoreDb, attemptId, payment.id, error.message);
        res.status(200).json({ status: 'payment_validation_review_required' });
        return;
      }
      throw error;
    }
  } catch (error) {
    console.error('[MercadoPago Webhook] Erro transitório ao processar:', error);
    res.status(500).json({ status: 'retry' });
  }
}

function obterItensMasterPatrocinio(patrocinadorId, catalogoSnap) {
  // O ID canônico é sempre o ID do documento; o campo id do payload do sponsor não o substitui.
  const itens = catalogoSnap.docs.map((d) => ({ ...(d.data() || {}), id: d.id }));
  // Itens desativados pelo próprio patrocinador não podem ser injetados no cardápio.
  const itensAtivos = itens.filter((item) => item.ativo !== false);
  if (catalogoSnap.size > 0 || patrocinadorId !== 'spn-bierhaus-demo') return itensAtivos;
  return [
    {
      id: 'chopp-artesanal-ipa-500',
      nome: 'Chopp Artesanal BierHaus IPA 500ml',
      categoriaSugerida: 'Chopps & Cervejas',
      descricaoOficial: 'Cerveja artesanal fresca com lúpulos nobres cítricos.',
      fotoOficialUrl: '/images/demo/coquetel.webp',
      precoSugerido: 22,
      obrigatorioNoCardapio: true,
      seloPatrocinador: 'Chopp Oficial Parceiro',
    },
    {
      id: 'cerveja-lager-longneck',
      nome: 'BierHaus German Lager Long Neck',
      categoriaSugerida: 'Cervejas Especiais',
      descricaoOficial: 'Puro malte refrescante, coloração dourada.',
      fotoOficialUrl: '/images/demo/coquetel.webp',
      precoSugerido: 16,
      obrigatorioNoCardapio: true,
      seloPatrocinador: 'Parceiro Master',
    },
  ];
}

function montarItemPatrocinado(itemMaster, patrocinadorId) {
  const idMaster = String(itemMaster.id || '').trim();
  if (!idMaster || idMaster.includes('/') || idMaster.length > 100) {
    throw new functions.https.HttpsError('failed-precondition', 'Catálogo contém identificador de produto inválido.');
  }
  const preco = Number(itemMaster.precoSugerido || 0);
  if (!Number.isFinite(preco) || preco < 0) {
    throw new functions.https.HttpsError('failed-precondition', 'Catálogo contém preço inválido.');
  }
  return {
    id: 'spn-' + idMaster,
    nome: String(itemMaster.nome || 'Produto patrocinado').slice(0, 120),
    categoria: String(itemMaster.categoriaSugerida || 'Especiais da Casa').slice(0, 80),
    descricao: String(itemMaster.descricaoOficial || '').slice(0, 1000),
    precoBase: preco,
    fotoUrl: String(itemMaster.fotoOficialUrl || '').slice(0, 2048),
    ativo: true,
    ordem: -100,
    posicaoFixaTopo: true,
    origemPatrocinadorId: patrocinadorId,
    bloqueadoParaExclusao: itemMaster.obrigatorioNoCardapio !== false,
    seloPatrocinador: String(itemMaster.seloPatrocinador || 'Parceiro Oficial').slice(0, 80),
  };
}

function criarRefsRateLimitValidacaoCodigo(firestoreDb, codigo, rawRequest) {
  const ipKey = sanitizarChave(extrairIpConviavel(rawRequest));
  const codigoHash = crypto.createHash('sha256').update(codigo).digest('hex');
  const rateCollection = firestoreDb.collection('_activation_validation_rate_limits');
  return {
    ipRef: rateCollection.doc('ip_' + ipKey),
    codigoRef: rateCollection.doc('codigo_' + codigoHash),
  };
}

async function verificarRateLimitValidacaoCodigo(firestoreDb, refs) {
  await firestoreDb.runTransaction(async (tx) => {
    const [ipSnap, codigoSnap] = await Promise.all([tx.get(refs.ipRef), tx.get(refs.codigoRef)]);
    const bloqueio = verificarBloqueioAtivo({
      ipData: ipSnap.exists ? ipSnap.data() : null,
      userData: codigoSnap.exists ? codigoSnap.data() : null,
      globalData: null,
      agora: Date.now(),
    });
    if (bloqueio.bloqueado) {
      throw new functions.https.HttpsError('resource-exhausted', bloqueio.mensagem);
    }
  });
}

async function registrarResultadoRateLimitValidacaoCodigo(firestoreDb, refs, sucesso) {
  await firestoreDb.runTransaction(async (tx) => {
    const [ipSnap, codigoSnap] = await Promise.all([tx.get(refs.ipRef), tx.get(refs.codigoRef)]);
    const agora = Date.now();
    const curIpData = ipSnap.exists ? ipSnap.data() : null;
    const curCodigoData = codigoSnap.exists ? codigoSnap.data() : null;

    // Revalidação atômica de bloqueio para eliminar janela TOCTOU sob rajadas paralelas.
    const bloqueioTransacional = verificarBloqueioAtivo({
      ipData: curIpData,
      userData: curCodigoData,
      globalData: null,
      agora,
    });
    if (bloqueioTransacional.bloqueado) {
      throw new functions.https.HttpsError('resource-exhausted', bloqueioTransacional.mensagem);
    }

    if (sucesso) {
      // Limpa somente a contagem do código correto. Preservar a janela por IP
      // impede que um atacante use um voucher válido para zerar tentativas de enumeração.
      tx.delete(refs.codigoRef);
      return;
    }
    const payloads = calcularPayloadsFalha({
      curIpData: curIpData || {},
      curUserData: curCodigoData || {},
      curGlobalData: {},
      agora,
    });
    tx.set(refs.ipRef, payloads.ipPayload, { merge: true });
    tx.set(refs.codigoRef, payloads.userPayload, { merge: true });
  });
}

async function executarValidarCodigoAtivacaoComRateLimit(firestoreDb, payload, rawRequest) {
  const codigo = normalizarCodigoAtivacao(payload?.codigo);
  const refs = criarRefsRateLimitValidacaoCodigo(firestoreDb, codigo, rawRequest);
  await verificarRateLimitValidacaoCodigo(firestoreDb, refs);
  try {
    const resultado = await executarValidarCodigoAtivacao(firestoreDb, payload);
    await registrarResultadoRateLimitValidacaoCodigo(firestoreDb, refs, true);
    return resultado;
  } catch (error) {
    await registrarResultadoRateLimitValidacaoCodigo(firestoreDb, refs, false);
    throw error;
  }
}

async function executarAtivarInstancia(firestoreDb, authUid, authToken, payload, rawRequest) {
  if (!authUid) throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  const provedorAuth = authToken?.firebase?.sign_in_provider;
  if (!provedorAuth || provedorAuth === 'anonymous' ||
      authToken?.role === 'sponsor' || typeof authToken?.patrocinadorId === 'string') {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'Use uma conta de proprietário permanente para consumir a licença; sessões anônimas ou B2B não podem assumir a titularidade.'
    );
  }
  const modoAutoCadastroTrial = (payload?.modoAutoCadastroTrial === true || payload?.modoAutoCadastroFree === true) && !payload?.codigo;
  const codigo = modoAutoCadastroTrial
    ? `TRIAL-${crypto.randomBytes(6).toString('hex').toUpperCase()}`
    : normalizarCodigoAtivacao(payload?.codigo);
  const slug = String(payload?.slug || '').trim().toLowerCase();
  const nome = String(payload?.restauranteNome || '').trim().slice(0, 120);
  const modo = ['com_garcom', 'hibrido', 'balcao'].includes(payload?.modoOperacao) ? payload.modoOperacao : 'hibrido';
  if ((!modoAutoCadastroTrial && !/^[A-Z0-9_-]{4,100}$/.test(codigo)) || !nome || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 60) {
    throw new functions.https.HttpsError('invalid-argument', 'Nome, código ou endereço público inválido.');
  }

  const restRef = firestoreDb.collection('restaurantes').doc(authUid);
  const existenteAntes = await restRef.get();
  if (existenteAntes.exists) {
    const atual = existenteAntes.data() || {};
    const trialJaCriado = modoAutoCadastroTrial && String(atual.licenca?.id || '').startsWith('TRIAL-') && !!atual.trialFimEm;
    if (atual.ownerId === authUid && (atual.licenca?.id === codigo || trialJaCriado)) {
      return { ...atual, id: existenteAntes.id, _tipoAtivacao: trialJaCriado ? 'trial' : (atual.patrocinio?.ativo ? 'patrocinio' : 'licenca'), idempotente: true };
    }
    throw new functions.https.HttpsError('already-exists', 'Este usuário já possui um estabelecimento cadastrado.');
  }

  if (!modoAutoCadastroTrial) {
    // A callable de ativação também aplica o rate limit: não pode ser possível
    // contornar a proteção chamando diretamente a função sem passar pela tela de validação.
    try {
      await executarValidarCodigoAtivacaoComRateLimit(firestoreDb, { codigo }, rawRequest);
    } catch (error) {
      // Duas requisições concorrentes podem consumir a licença entre a leitura acima
      // e a validação. Se a primeira já criou este tenant com o mesmo código, o retry
      // é idempotente; caso contrário, a falha original é propagada.
      const existenteDepois = await restRef.get();
      const atual = existenteDepois.exists ? existenteDepois.data() || {} : {};
      if (existenteDepois.exists && atual.ownerId === authUid && atual.licenca?.id === codigo) {
        return { ...atual, id: existenteDepois.id, _tipoAtivacao: atual.patrocinio?.ativo ? 'patrocinio' : 'licenca', idempotente: true };
      }
      throw error;
    }
  }

  const slugRef = firestoreDb.collection('slugs').doc(slug);
  const publicSlugQuery = firestoreDb.collection('restaurantes_publicos').where('slug', '==', slug).limit(2);
  const legacySlugQuery = firestoreDb.collection('restaurantes').where('slug', '==', slug).limit(2);
  const concessaoRef = firestoreDb.collection('concessoes').doc(codigo);
  const arquivoRef = firestoreDb.collection('arquivo_morto_licencas').doc(codigo);
  let resultado = null;

  await firestoreDb.runTransaction(async (tx) => {
    const [restSnap, slugSnap, concessaoSnap, arquivoSnap, publicSlugSnap, legacySlugSnap] = await Promise.all([
      tx.get(restRef), tx.get(slugRef), tx.get(concessaoRef), tx.get(arquivoRef),
      tx.get(publicSlugQuery), tx.get(legacySlugQuery),
    ]);
    if (restSnap.exists) {
      const atual = restSnap.data() || {};
      const trialJaCriado = modoAutoCadastroTrial && String(atual.licenca?.id || '').startsWith('TRIAL-') && !!atual.trialFimEm;
      if (atual.ownerId === authUid && (atual.licenca?.id === codigo || trialJaCriado)) {
        resultado = { ...atual, id: restSnap.id, _tipoAtivacao: trialJaCriado ? 'trial' : (atual.patrocinio?.ativo ? 'patrocinio' : 'licenca'), idempotente: true };
        return;
      }
      throw new functions.https.HttpsError('already-exists', 'Este usuário já possui um estabelecimento cadastrado.');
    }
    if (arquivoSnap.exists) {
      throw new functions.https.HttpsError('failed-precondition', 'Este código já foi consumido e arquivado; não pode ser reutilizado.');
    }
    const slugOcupadoEmPerfilPublico = publicSlugSnap.docs.some((d) => d.id !== authUid);
    const slugOcupadoEmRaizLegada = legacySlugSnap.docs.some((d) => d.id !== authUid);
    if ((slugSnap.exists && slugSnap.data()?.ownerId !== authUid) ||
        slugOcupadoEmPerfilPublico || slugOcupadoEmRaizLegada) {
      throw new functions.https.HttpsError('already-exists', 'Este endereço público já está em uso. Escolha outro slug.');
    }

    if (modoAutoCadastroTrial) {
      // Novo cadastro recebe avaliação Pro por 30 dias, sem cobrança ou conversão automática.
      const plano='pro', agora=new Date(), trialFim=new Date(agora.getTime()+30*24*60*60*1000);
      const limites={maxPratos:9999,maxItensMenu:9999,maxMesas:20};
      const restaurante={
        id:authUid,ownerId:authUid,slug,nome,plano,maxMesas:20,maxPratos:9999,maxItensMenu:9999,
        trialInicioEm:agora.toISOString(),trialFimEm:trialFim.toISOString(),trialStatus:'ativo',
        licenca:{id:codigo,plano,limites},
        termsAcceptedAt: String(payload?.termsAcceptedAt || agora.toISOString()),
        termsVersion: String(payload?.termsVersion || '1.0.0'),
        configuracoes: {
          corPrimaria: '#E11D48', tema: 'light',
          capaUrl: '', modoOperacao: modo,
        },
        criadoEm: admin.firestore.FieldValue.serverTimestamp(),
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      };
      tx.create(restRef, restaurante);
      tx.set(firestoreDb.collection('restaurantes_publicos').doc(authUid),
        montarPerfilPublicoRestaurante(authUid, restaurante), { merge: false });
      tx.set(slugRef, {
        slug, ownerId: authUid, restauranteNome: nome,
        criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
      resultado = { ...restaurante, id: authUid, _tipoAtivacao: 'trial' };
      return;
    }

    if (concessaoSnap.exists) {
      const licData = concessaoSnap.data() || {};
      validarDisponibilidadeAtivacao(licData, codigo);
      const plano = String(licData.plano || 'free');
      const limites = licData.limites || (plano === 'pro'
        ? { maxPratos: 9999, maxItensMenu: 9999, maxMesas: 20 }
        : plano === 'enterprise'
          ? { maxPratos: 9999, maxItensMenu: 9999, maxMesas: 999 }
          : { maxPratos: 9999, maxItensMenu: 9999, maxMesas: 5 });
      const agora = new Date();
      const restaurante = {
        id: authUid, ownerId: authUid, slug, nome, plano,
        maxMesas: limites.maxMesas, maxPratos: limites.maxPratos,
        licenca: { id: codigo, plano, limites },
        termsAcceptedAt: String(payload?.termsAcceptedAt || agora.toISOString()),
        termsVersion: String(payload?.termsVersion || '1.0.0'),
        configuracoes: {
          corPrimaria: '#E11D48', tema: 'light',
          capaUrl: '', modoOperacao: modo,
        },
        criadoEm: admin.firestore.FieldValue.serverTimestamp(),
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      };
      const dadosConsolidados = {
        ...licData, status: 'utilizada', consumidaEm: agora, ativadaEm: agora,
        restauranteId: authUid, restauranteNome: nome, slug, ownerId: authUid,
      };
      tx.create(restRef, restaurante);
      tx.set(firestoreDb.collection('restaurantes_publicos').doc(authUid),
        montarPerfilPublicoRestaurante(authUid, restaurante), { merge: false });
      tx.set(slugRef, {
        slug, ownerId: authUid, restauranteNome: nome,
        criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
      tx.create(arquivoRef, {
        id: codigo, codigo, arquivadoEm: admin.firestore.FieldValue.serverTimestamp(),
        motivo: 'ativacao_concluida', restauranteId: authUid,
        restauranteNome: nome, slug, ownerId: authUid,
        snapshotJson: JSON.stringify(dadosConsolidados),
        dadosLicenca: dadosConsolidados,
      });
      tx.delete(concessaoRef);
      resultado = { ...restaurante, _tipoAtivacao: 'licenca' };
      return;
    }

    const voucher = await localizarLoteVoucher(firestoreDb, codigo, tx);
    if (!voucher) {
      throw new functions.https.HttpsError('not-found', 'Código de ativação inválido ou concessão não encontrada.');
    }
    const { loteDoc, lote, patrocinadorId } = voucher;
    const patRef = firestoreDb.collection('patrocinadores').doc(patrocinadorId);
    // Limita a leitura e o volume transacional; 451 permite detectar excesso sem varrer catálogo ilimitado.
    const catalogoQuery = patRef.collection('catalogo_master').limit(451);
    const [patSnap, catalogoSnap] = await Promise.all([tx.get(patRef), tx.get(catalogoQuery)]);
    if (!patSnap.exists || patSnap.data()?.ativo !== true) {
      throw new functions.https.HttpsError('failed-precondition', 'Patrocinador inativo ou inexistente.');
    }
    const expiracao = millisDataAtivacao(lote.dataExpiracao);
    if (lote.dataExpiracao && expiracao === null) {
      throw new functions.https.HttpsError('failed-precondition', 'A validade da campanha está em formato inválido.');
    }
    if (expiracao !== null && Date.now() > expiracao) {
      throw new functions.https.HttpsError('failed-precondition', 'A validade desta campanha de patrocínio expirou.');
    }
    const cotas = validarCotaLoteVoucher(lote);
    const pat = patSnap.data() || {};
    if (catalogoSnap.size > 450) {
      throw new functions.https.HttpsError('failed-precondition', 'Catálogo Master excede o limite de 450 documentos.');
    }
    const itensMaster = obterItensMasterPatrocinio(patrocinadorId, catalogoSnap);
    if (itensMaster.length === 0) {
      throw new functions.https.HttpsError('failed-precondition', 'Patrocinador sem produtos cadastrados no Catálogo Master.');
    }
    if (itensMaster.length > 450) {
      throw new functions.https.HttpsError('failed-precondition', 'O catálogo excede o limite seguro de itens por ativação.');
    }
    const itens = itensMaster.map((item) => montarItemPatrocinado(item, patrocinadorId));
    const dataBase = new Date();
    const meses = Math.max(1, Math.min(36, Number(lote.validadeMeses) || 6));
    const expiracaoPatrocinio = adicionarMesesSemOverflow(dataBase, meses).toISOString();
    const categorias = Array.from(new Set(itensMaster.map((i) =>
      String(i.categoriaSugerida || 'Especiais da Casa').trim()
    ).filter(Boolean)));
    if (categorias.length === 0) categorias.push('Especiais da Casa');
    const categoriaPrincipal = categorias[0];
    const vinculo = {
      restauranteId: authUid, nomeRestaurante: nome, slugRestaurante: slug,
      codigoVoucherUtilizado: codigo, ativadoEm: new Date().toISOString(), status: 'ativo',
    };
    const vinculados = Array.isArray(lote.restaurantesVinculados) ? lote.restaurantesVinculados.slice() : [];
    if (vinculados.some((v) => v.restauranteId === authUid)) {
      throw new functions.https.HttpsError('already-exists', 'Este estabelecimento já consumiu uma cota deste lote.');
    }
    const restaurante = {
      id: authUid, ownerId: authUid, slug, nome, plano: 'pro',
      maxMesas: 30, maxPratos: 60, maxItensMenu: 60,
      licenca: { id: codigo, plano: 'pro', limites: { maxPratos: 60, maxItensMenu: 60, maxMesas: 30 } },
      termsAcceptedAt: String(payload?.termsAcceptedAt || new Date().toISOString()),
      termsVersion: String(payload?.termsVersion || '1.0.0'),
      configuracoes: {
        corPrimaria: '#E11D48', tema: 'light',
        capaUrl: '', modoOperacao: modo,
      },
      assinatura: {
        planoId: 'plan_b2b_patrocinado_v1',
        apelido: 'Patrocinado por ' + String(pat.nomeFantasia || 'Parceiro MAYaMenu'),
        versao: '1.0.0', contratadoEm: new Date().toISOString(),
        dataExpiracao: expiracaoPatrocinio, valorContratado: 0,
        periodicidade: 'patrocinado',
        limites: {
          maxMesas: 30, maxItensMenu: 60,
          modulosPermitidos: ['cardapio', 'mesas', 'kds', 'garcom', 'analytics', 'patrocinio_topo'],
        },
        garantiaAcordo: 'inalteravel', status: 'ativa',
      },
      patrocinio: {
        ativo: true, patrocinadorId, patrocinadorNome: String(pat.nomeFantasia || ''),
        loteId: loteDoc.id, dataExpiracao: expiracaoPatrocinio,
        itensInjetados: itens.map((i) => i.id),
        slots: [{
          patrocinadorId, patrocinadorNome: String(pat.nomeFantasia || ''),
          categoriaSugerida: categoriaPrincipal, categoriasSugeridas: categorias,
          loteId: loteDoc.id,
          codigoVoucher: codigo, itensInjetados: itens.map((i) => i.id),
          mesesAdicionados: meses, vinculadoEm: new Date().toISOString(),
        }],
      },
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    };
    tx.create(restRef, restaurante);
    tx.set(firestoreDb.collection('restaurantes_publicos').doc(authUid),
      montarPerfilPublicoRestaurante(authUid, restaurante), { merge: false });
    tx.set(slugRef, {
      slug, ownerId: authUid, restauranteNome: nome,
      criadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    for (const item of itens) {
      tx.create(restRef.collection('cardapio').doc(item.id), item);
    }
    tx.update(loteDoc.ref, {
      licencasAtivadas: cotas.usadas + 1,
      restaurantesVinculados: [...vinculados, vinculo],
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    resultado = { ...restaurante, _tipoAtivacao: 'patrocinio' };
  });

  return {
    ...resultado,
    criadoEm: resultado.criadoEm?.toDate ? resultado.criadoEm.toDate().toISOString() : new Date().toISOString(),
    atualizadoEm: resultado.atualizadoEm?.toDate ? resultado.atualizadoEm.toDate().toISOString() : new Date().toISOString(),
  };
}

function normalizarCategoriaPatrocinio(valor) {
  return String(valor || 'Especiais da Casa')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

async function executarAtivarPatrocinio(firestoreDb, authUid, token, payload, rawRequest) {
  if (!authUid) throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  const restauranteId = String(payload?.restauranteId || '').trim();
  const codigo = normalizarCodigoAtivacao(payload?.codigoVoucher);
  if (!restauranteId || !/^[A-Z0-9_-]{4,100}$/.test(codigo)) throw new functions.https.HttpsError('invalid-argument', 'Restaurante e voucher são obrigatórios.');
  const superadmin = token?.superadmin === true;
  const restRef = firestoreDb.collection('restaurantes').doc(restauranteId);
  // Confere o vínculo antes de consumir tentativas do voucher em nome de outro tenant.
  const restAuthSnap = await restRef.get();
  if (!restAuthSnap.exists) throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  if (!superadmin && restAuthSnap.data()?.ownerId !== authUid) {
    throw new functions.https.HttpsError('permission-denied', 'Somente o titular ou SuperAdmin pode vincular patrocínio.');
  }
  // A ativação direta do voucher também passa pelo mesmo limitador da validação pública.
  await executarValidarCodigoAtivacaoComRateLimit(firestoreDb, { codigo }, rawRequest);
  let resultado = null;

  const arquivoRef = firestoreDb.collection('arquivo_morto_licencas').doc(codigo);
  await firestoreDb.runTransaction(async (tx) => {
    const [restSnap, arquivoSnap] = await Promise.all([tx.get(restRef), tx.get(arquivoRef)]);
    if (!restSnap.exists) throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
    if (arquivoSnap.exists) {
      throw new functions.https.HttpsError('failed-precondition', 'Este código já foi consumido e arquivado; não pode ser reutilizado como voucher.');
    }
    const rest = restSnap.data() || {};
    if (rest.suspenso === true || rest.configuracoes?.suspenso === true) {
      throw new functions.https.HttpsError('failed-precondition', 'Não é possível vincular patrocínio a um estabelecimento suspenso.');
    }
    if (!superadmin && rest.ownerId !== authUid) {
      throw new functions.https.HttpsError('permission-denied', 'Somente o titular ou SuperAdmin pode vincular patrocínio.');
    }
    const voucher = await localizarLoteVoucher(firestoreDb, codigo, tx);
    if (!voucher) throw new functions.https.HttpsError('not-found', 'Voucher de patrocínio não encontrado.');
    const { loteDoc, lote, patrocinadorId } = voucher;
    const patRef = firestoreDb.collection('patrocinadores').doc(patrocinadorId);
    // Limita a leitura e o volume transacional; 451 permite detectar excesso sem varrer catálogo ilimitado.
    const catalogoQuery = patRef.collection('catalogo_master').limit(451);
    const [patSnap, catalogoSnap] = await Promise.all([tx.get(patRef), tx.get(catalogoQuery)]);
    if (!patSnap.exists || patSnap.data()?.ativo !== true) throw new functions.https.HttpsError('failed-precondition', 'Patrocinador inativo.');
    const expiracaoLote = millisDataAtivacao(lote.dataExpiracao);
    if (lote.dataExpiracao && expiracaoLote === null) throw new functions.https.HttpsError('failed-precondition', 'Validade da campanha inválida.');
    if (expiracaoLote !== null && Date.now() > expiracaoLote) throw new functions.https.HttpsError('failed-precondition', 'Campanha expirada.');
    const cotas = validarCotaLoteVoucher(lote);
    const pat = patSnap.data() || {};
    const patrocinioExistente = rest.patrocinio || {};
    const slots = Array.isArray(patrocinioExistente.slots) ? patrocinioExistente.slots : (
      patrocinioExistente.ativo ? [{
        patrocinadorId: patrocinioExistente.patrocinadorId,
        patrocinadorNome: patrocinioExistente.patrocinadorNome,
        categoriaSugerida: 'Chopps & Cervejas',
        itensInjetados: patrocinioExistente.itensInjetados || [],
      }] : []
    );
    if (catalogoSnap.size > 450) {
      throw new functions.https.HttpsError('failed-precondition', 'Catálogo Master excede o limite de 450 documentos.');
    }
    const itensMaster = obterItensMasterPatrocinio(patrocinadorId, catalogoSnap);
    if (itensMaster.length === 0) {
      throw new functions.https.HttpsError('failed-precondition', 'Patrocinador sem produtos cadastrados no Catálogo Master.');
    }
    const categoriasNovas = new Set(itensMaster.map((i) =>
      normalizarCategoriaPatrocinio(i.categoriaSugerida)
    ).filter(Boolean));
    if (categoriasNovas.size === 0) categoriasNovas.add('especiais da casa');
    if (slots.some((slot) => slot.patrocinadorId === patrocinadorId)) {
      throw new functions.https.HttpsError('already-exists', 'Esta marca já está vinculada ao estabelecimento.');
    }
    const categoriasExistentes = new Set(slots.flatMap((slot) => {
      const categoriasSlot = Array.isArray(slot.categoriasSugeridas)
        ? slot.categoriasSugeridas
        : [slot.categoriaSugerida || 'Especiais da Casa'];
      return categoriasSlot.map((categoria) => normalizarCategoriaPatrocinio(categoria)).filter(Boolean);
    }));
    if (Array.from(categoriasNovas).some((categoria) => categoriasExistentes.has(categoria))) {
      throw new functions.https.HttpsError('failed-precondition', 'Conflito de categoria com outro patrocinador já vinculado.');
    }
    const meses = Math.max(1, Math.min(36, Number(lote.validadeMeses) || 6));
    const agora = new Date();
    const expiracoesProVigentes = [
      rest.assinatura?.dataExpiracao,
      patrocinioExistente.dataExpiracao,
    ]
      .map(millisDataAtivacao)
      .filter((timestamp) => timestamp !== null && timestamp > agora.getTime());
    // A ativação B2B não pode encurtar nem apagar um período PRO pago vigente.
    const dataBase = expiracoesProVigentes.length
      ? new Date(Math.max(...expiracoesProVigentes))
      : agora;
    const novaExpiracao = adicionarMesesSemOverflow(dataBase, meses).toISOString();
    const assinaturaAnterior = patrocinioExistente.assinaturaAnterior || (
      rest.assinatura?.planoId !== 'plan_b2b_patrocinado_v1' ? (rest.assinatura || null) : null
    );
    const itens = itensMaster.map((i) => montarItemPatrocinado(i, patrocinadorId));
    if (itens.length > 450) throw new functions.https.HttpsError('failed-precondition', 'Catálogo excede o limite seguro por ativação.');
    const refs = itens.map((i) => restRef.collection('cardapio').doc(i.id));
    const existentes = await Promise.all(refs.map((ref) => tx.get(ref)));
    existentes.forEach((snap, index) => {
      if (snap.exists && snap.data()?.origemPatrocinadorId !== patrocinadorId) {
        throw new functions.https.HttpsError('already-exists', 'Produto patrocinado conflita com item já existente no cardápio.');
      }
    });
    const vinculados = Array.isArray(lote.restaurantesVinculados) ? lote.restaurantesVinculados.slice() : [];
    const vinculoExistente = vinculados.find((v) => v.restauranteId === restauranteId);
    if (vinculoExistente) throw new functions.https.HttpsError('already-exists', 'Este restaurante já consumiu uma cota deste lote.');

    const categorias = Array.from(categoriasNovas);
    const novoSlot = {
      patrocinadorId, patrocinadorNome: String(pat.nomeFantasia || ''),
      categoriaSugerida: categorias[0] || 'especiais da casa',
      categoriasSugeridas: categorias,
      loteId: loteDoc.id, codigoVoucher: codigo,
      itensInjetados: itens.map((i) => i.id), mesesAdicionados: meses,
      vinculadoEm: agora.toISOString(),
    };
    const novosSlots = [...slots, novoSlot];
    const todosItens = Array.from(new Set([...(patrocinioExistente.itensInjetados || []), ...itens.map((i) => i.id)]));
    const novoVinculo = {
      restauranteId, nomeRestaurante: String(rest.nome || ''),
      slugRestaurante: String(rest.slug || ''),
      codigoVoucherUtilizado: codigo, ativadoEm: agora.toISOString(), status: 'ativo',
    };
    tx.update(loteDoc.ref, {
      licencasAtivadas: cotas.usadas + 1,
      restaurantesVinculados: [...vinculados, novoVinculo],
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    itens.forEach((item, index) => {
      if (existentes[index].exists) tx.set(refs[index], item, { merge: true });
      else tx.create(refs[index], item);
    });
    tx.update(restRef, {
      plano: 'pro', maxMesas: 30, maxPratos: 60, maxItensMenu: 60,
      assinatura: {
        ativa: true,
        planoId: 'plan_b2b_patrocinado_v1',
        apelido: 'Patrocinado por ' + String(pat.nomeFantasia || ''),
        versao: '1.0.0', contratadoEm: agora.toISOString(),
        dataExpiracao: novaExpiracao, valorContratado: 0,
        periodicidade: 'patrocinado',
        limites: { maxMesas: 30, maxItensMenu: 60, modulosPermitidos: ['cardapio', 'mesas', 'kds', 'garcom', 'analytics', 'patrocinio_topo'] },
        garantiaAcordo: 'inalteravel', status: 'ativa',
      },
      patrocinio: {
        ativo: true, patrocinadorId, patrocinadorNome: String(pat.nomeFantasia || ''),
        loteId: loteDoc.id, dataExpiracao: novaExpiracao,
        itensInjetados: todosItens, slots: novosSlots,
        // Preserva a referência da assinatura paga anterior para auditoria e reconciliação.
        assinaturaAnterior,
      },
      atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
    });
    resultado = { sucesso: true, novaDataExpiracao: novaExpiracao, mesesAdicionados: meses };
  });
  return resultado;
}

exports.garantirCredencialMesa = functions.https.onCall(async (data, context) => {
  return executarGarantirCredencialMesa(getDb(), context.auth?.uid, context.auth?.token, data);
});

exports.emitirSessaoMesa = functions
  .runWith({ secrets: ['MESA_SESSION_SECRET'] })
  .https.onCall(async (data, context) => {
    return executarEmissaoSessaoMesa(getDb(), context.auth?.uid, data);
  });

exports.criarPedidoCliente = functions
  .runWith({ secrets: ['MESA_SESSION_SECRET'] })
  .https.onCall(async (data, context) => {
    return executarCriacaoPedidoCliente(getDb(), context.auth?.uid, data);
  });

exports.lancarPedidoGarcom = functions.https.onCall(async (data, context) => {
  return executarLancamentoPedidoGarcom(getDb(), context.auth?.uid, context.auth?.token, data);
});

exports.abrirSessaoSelfServiceBackend = functions
  .runWith({ secrets: ['MESA_SESSION_SECRET'] })
  .https.onCall(async (data, context) => {
    return executarAbrirSessaoSelfService(getDb(), context.auth?.uid, data);
  });

exports.lancarConsumoSelfServiceBackend = functions
  .runWith({ secrets: ['MESA_SESSION_SECRET'] })
  .https.onCall(async (data, context) => {
    return executarLancamentoSelfService(getDb(), context.auth?.uid, context.auth?.token, data);
  });

exports.definirTaxaServicoMesaBackend = functions.https.onCall(async (data, context) => {
  return executarDefinirTaxaServicoMesa(getDb(), context.auth?.uid, context.auth?.token, data);
});

exports.fecharComandaBackend = functions.https.onCall(async (data, context) => {
  return executarFecharComanda(getDb(), context.auth?.uid, context.auth?.token, data);
});

/**
 * Registra chamado do garçom com validação do QR físico no backend.
 * Cria/atualiza a comanda atomicamente e aplica cooldown de 120 segundos no servidor.
 */
async function executarChamarGarcom(firestoreDb, authUid, payload) {
  const { restauranteId, mesa, nomeCliente, motivo, qrCredencial } = payload || {};
  if (!authUid) throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  if (!restauranteId || mesa === undefined || mesa === null ||
      typeof qrCredencial !== 'string' || qrCredencial.trim().length < 16 || qrCredencial.length > 512) {
    throw new functions.https.HttpsError('invalid-argument', 'Dados do chamado ou credencial QR inválidos.');
  }
  let restDoc = await firestoreDb.collection('restaurantes').doc(String(restauranteId)).get();
  if (!restDoc.exists) {
    const q = await firestoreDb.collection('restaurantes').where('slug', '==', String(restauranteId)).limit(1).get();
    if (!q.empty) restDoc = q.docs[0];
  }
  if (!restDoc.exists) throw new functions.https.HttpsError('not-found', 'Restaurante não encontrado.');
  const restData = restDoc.data() || {};
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError('failed-precondition', 'Estabelecimento suspenso.');
  }
  const mesaInformada = String(mesa).trim();
  const numeroMesa = Number(mesaInformada);
  if (!/^\d+$/.test(mesaInformada) || !Number.isSafeInteger(numeroMesa) || numeroMesa < 1 || numeroMesa > 99999) {
    throw new functions.https.HttpsError('invalid-argument', 'Número de mesa inválido.');
  }
  validarLimiteMesaLicenciado(restData, numeroMesa);
  // IDs numéricos de mesa são canônicos: "01" e "1" não podem divergir.
  const mesaStr = String(numeroMesa);
  const mesaRef = restDoc.ref.collection('mesas').doc(mesaStr);
  const comandaRef = mesaRef.collection('comandas_abertas').doc(authUid);
  const nome = String(nomeCliente || 'Cliente').trim().slice(0, 80) || 'Cliente';
  const motivoSeguro = String(motivo || 'Atendimento').trim().slice(0, 80) || 'Atendimento';
  await firestoreDb.runTransaction(async (t) => {
    const [mesaSnap, comandaSnap] = await Promise.all([t.get(mesaRef), t.get(comandaRef)]);
    if (!mesaSnap.exists) throw new functions.https.HttpsError('not-found', 'Mesa não cadastrada.');
    const m = mesaSnap.data() || {};
    if (m.ativa !== true ||
        ['inativa', 'bloqueada', 'reservada'].includes(m.statusEstrutural)) {
      throw new functions.https.HttpsError('failed-precondition', 'Mesa indisponível.');
    }
    const ultimoChamadoMesa = m.ultimoChamadoGarcomEm;
    const ultimoChamadoMesaMs = ultimoChamadoMesa?.toMillis
      ? ultimoChamadoMesa.toMillis()
      : (ultimoChamadoMesa instanceof Date ? ultimoChamadoMesa.getTime() : 0);
    if (ultimoChamadoMesaMs && Date.now() - ultimoChamadoMesaMs < 120000) {
      throw new functions.https.HttpsError('resource-exhausted', 'Esta mesa já solicitou atendimento. Aguarde antes de chamar novamente.');
    }
    const recebido = hashQrCredencial(qrCredencial.trim());
    if (typeof m.qrCredencialHash !== 'string' || !compararSegredoConstante(recebido, m.qrCredencialHash)) {
      throw new functions.https.HttpsError('permission-denied', 'QR Code inválido ou revogado.');
    }
    if (comandaSnap.exists && (comandaSnap.data() || {}).arquivada !== true) {
      const c = comandaSnap.data() || {};
      if (c.status === 'pago') {
        throw new functions.https.HttpsError('failed-precondition', 'A comanda já foi encerrada.');
      }
      const ultimo = c.chamadoGarcom?.solicitadoEm;
      const ultimoMs = ultimo?.toMillis ? ultimo.toMillis() : (ultimo instanceof Date ? ultimo.getTime() : 0);
      if (ultimoMs && Date.now() - ultimoMs < 120000) {
        throw new functions.https.HttpsError('resource-exhausted', 'Aguarde antes de solicitar o garçom novamente.');
      }
      t.update(comandaRef, {
        arquivada: false,
        chamadoGarcom: { ativo: true, solicitadoEm: admin.firestore.FieldValue.serverTimestamp(), motivo: motivoSeguro },
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
      t.update(mesaRef, {
        ...(m.statusEstrutural === 'livre' || !m.statusEstrutural ? { statusEstrutural: 'ocupada' } : {}),
        ultimoChamadoGarcomEm: admin.firestore.FieldValue.serverTimestamp(),
        ultimoChamadoGarcomPorUid: authUid,
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      if (comandaSnap.exists) {
        const oldPedidosSnap = await t.get(comandaRef.collection('pedidos'));
        oldPedidosSnap.forEach((pDoc) => t.delete(pDoc.ref));
      }
      t.set(comandaRef, {
        id: authUid, restauranteId: restDoc.id, slug: String(restData.slug || restDoc.id),
        nomeCliente: nome, mesa: numeroMesa, numeroMesa,
        subtotal: 0, status: 'pedindo', arquivada: false,
        criadoEm: admin.firestore.FieldValue.serverTimestamp(),
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
        chamadoGarcom: { ativo: true, solicitadoEm: admin.firestore.FieldValue.serverTimestamp(), motivo: motivoSeguro },
      });
      t.update(mesaRef, {
        ...(m.statusEstrutural === 'livre' || !m.statusEstrutural ? { statusEstrutural: 'ocupada' } : {}),
        ultimoChamadoGarcomEm: admin.firestore.FieldValue.serverTimestamp(),
        ultimoChamadoGarcomPorUid: authUid,
        atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  });
  return { sucesso: true };
}

/**
 * Desativa logicamente uma mesa física (sem exclusão física, preservando histórico e auditoria).
 * Valida permissão (owner/admin), inexistência de comandas abertas ou tickets KDS ativos,
 * e invalida/rotaciona a credencial QR da mesa dentro de uma única transação.
 */
async function executarDesativarMesa(firestoreDb, authUid, authToken, payload) {
  const { restauranteId, mesa } = payload || {};
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }
  if (!restauranteId || mesa === undefined || mesa === null || String(mesa).trim() === '') {
    throw new functions.https.HttpsError('invalid-argument', 'Campos restauranteId e mesa são obrigatórios.');
  }

  const restDoc = await resolverRestDoc(firestoreDb, restauranteId);
  await verificarPermissaoOperacionalRestaurante(
    firestoreDb,
    restDoc,
    authUid,
    authToken,
    ['owner', 'admin']
  );

  const mesaOriginal = String(mesa).trim();
  const mesaNormalizada = normalizarMesaIdentificador(mesa);
  const mesaStr = mesaNormalizada.mesaId;
  const numMesa = mesaNormalizada.numero;
  const mesaRef = restDoc.ref.collection('mesas').doc(mesaStr);
  const agoraServer = admin.firestore.FieldValue.serverTimestamp();
  let resultado = null;

  await firestoreDb.runTransaction(async (t) => {
    const mesaSnap = await t.get(mesaRef);
    if (!mesaSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Mesa não encontrada.');
    }
    const mData = mesaSnap.data() || {};

    const comandasSnap = await t.get(mesaRef.collection('comandas_abertas').limit(51));
    if (comandasSnap.size > 50) {
      throw new functions.https.HttpsError('failed-precondition', 'Mesa excede o limite seguro de 50 comandas para desativação; regularize o histórico primeiro.');
    }
    const temComandaAtiva = comandasSnap.docs.some((d) => {
      const c = d.data() || {};
      // Só é considerada encerrada quando os três marcadores financeiros coexistem.
      return c.status !== 'pago' || c.arquivada !== true || !c.pagoEm;
    });
    if (temComandaAtiva) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Não é possível desativar a mesa enquanto houver comandas abertas ou não pagas.'
      );
    }

    // Consulta as duas representações legadas e ambos os campos usados pelos produtores KDS.
    // A união por ID evita depender de um único tipo numérico/string.
    const valoresMesa = Array.from(new Set([numMesa, mesaStr, mesaOriginal]));
    const consultasKds = [];
    for (const campo of ['mesa', 'numeroMesa']) {
      for (const valor of valoresMesa) {
        consultasKds.push(t.get(
          restDoc.ref.collection('kds_tickets').where(campo, '==', valor).limit(51)
        ));
      }
    }
    const resultadosKds = await Promise.all(consultasKds);
    if (resultadosKds.some((snap) => snap.size > 50)) {
      throw new functions.https.HttpsError('failed-precondition', 'Mesa excede o limite seguro de 50 tickets KDS por representação para desativação; regularize o histórico primeiro.');
    }
    const ticketsUnicos = new Map();
    resultadosKds.forEach((snap) => snap.docs.forEach((d) => ticketsUnicos.set(d.id, d)));
    const temTicketAtivo = Array.from(ticketsUnicos.values()).some((d) => {
      const statusTicket = String((d.data() || {}).status || '').toLowerCase();
      // Só estados terminais conhecidos são ignorados. Status ausente/desconhecido bloqueia
      // a desativação por segurança, evitando deixar ticket órfão na cozinha.
      return !['entregue', 'cancelado', 'estornado'].includes(statusTicket);
    });
    if (temTicketAtivo) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'Não é possível desativar a mesa enquanto houver tickets ativos na cozinha.'
      );
    }

    if (mData.ativa === false && mData.statusEstrutural === 'inativa') {
      resultado = { sucesso: true, idempotente: true };
      return;
    }

    const versaoAtual = Number(mData.qrVersao) || 1;
    t.update(mesaRef, {
      ativa: false,
      statusEstrutural: 'inativa',
      qrCredencialHash: admin.firestore.FieldValue.delete(),
      qrCredencial: admin.firestore.FieldValue.delete(),
      qrVersao: versaoAtual + 1,
      desativadaEm: agoraServer,
      desativadaPorUid: authUid,
      atualizadoEm: agoraServer,
    });
    resultado = { sucesso: true, idempotente: false };
  });

  return resultado;
}

exports.criarLoteLicencasB2BSuperadminBackend = functions.https.onCall(async (data, context) => {
  return executarCriarLoteLicencasB2BSuperadmin(getDb(), context.auth?.uid, context.auth?.token, data);
});

exports.cadastrarPatrocinadorSuperadminBackend = functions.https.onCall(async (data, context) => {
  return executarCadastrarPatrocinadorSuperadmin(getDb(), context.auth?.uid, context.auth?.token, data);
});

exports.validarSessaoPatrocinadorBackend = functions.https.onCall(async (data, context) => {
  return executarValidarSessaoPatrocinador(getDb(), context.auth);
});

exports.autenticarPatrocinadorBackend = functions.https.onCall(async (data, context) => {
  return executarAutenticarPatrocinador(getDb(), data, context.rawRequest);
});

exports.processarSelloutOutbox = onDocumentCreated({
  document: 'restaurantes/{restauranteId}/_sellout_outbox/{eventId}',
  database: 'mayamenu-bd',
  region: 'us-central1',
  retry: true,
}, async (event) => {
  if (!event.data) return null;
  return executarProcessarSelloutOutbox(getDb(), event.params.restauranteId, event.params.eventId);
});

exports.validarCodigoAtivacaoBackend = functions.https.onCall(async (data, context) => {
  return executarValidarCodigoAtivacaoComRateLimit(getDb(), data, context.rawRequest);
});

exports.ativarInstanciaBackend = functions.https.onCall(async (data, context) => {
  return executarAtivarInstancia(getDb(), context.auth?.uid, context.auth?.token, data, context.rawRequest);
});

exports.ativarPatrocinioBackend = functions.https.onCall(async (data, context) => {
  return executarAtivarPatrocinio(getDb(), context.auth?.uid, context.auth?.token, data, context.rawRequest);
});

exports.chamarGarcomBackend = functions.https.onCall(async (data, context) => {
  return executarChamarGarcom(getDb(), context.auth?.uid, data);
});

exports.liberarMesaBackend = functions.https.onCall(async (data, context) => {
  return executarLiberarMesa(getDb(), context.auth?.uid, context.auth?.token, data);
});

exports.desativarMesaBackend = functions.https.onCall(async (data, context) => {
  return executarDesativarMesa(getDb(), context.auth?.uid, context.auth?.token, data);
});

/**
 * Reativa uma mesa desativada somente após nova validação operacional e rotação do QR.
 * A credencial em texto claro é retornada uma única vez ao titular/admin que solicitou a reativação.
 */
async function executarReativarMesa(firestoreDb, authUid, authToken, payload) {
  const { restauranteId, mesa } = payload || {};
  if (!authUid) throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  if (!restauranteId || mesa === undefined || mesa === null) {
    throw new functions.https.HttpsError('invalid-argument', 'Restaurante e mesa são obrigatórios.');
  }
  const restDoc = await resolverRestDoc(firestoreDb, restauranteId);
  await verificarPermissaoOperacionalRestaurante(
    firestoreDb, restDoc, authUid, authToken, ['owner', 'admin']
  );
  const restData = restDoc.data() || {};
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError('failed-precondition', 'Restaurante suspenso não pode reativar mesas.');
  }

  const mesaNormalizada = normalizarMesaIdentificador(mesa);
  validarLimiteMesaLicenciado(restData, mesaNormalizada.numero);
  const mesaStr = mesaNormalizada.mesaId;
  const mesaRef = restDoc.ref.collection('mesas').doc(mesaStr);
  const qrCredencial = crypto.randomBytes(24).toString('hex');
  const qrCredencialHash = hashQrCredencial(qrCredencial);
  const agoraServer = admin.firestore.FieldValue.serverTimestamp();
  let resultado = null;

  await firestoreDb.runTransaction(async (t) => {
    const mesaSnap = await t.get(mesaRef);
    if (!mesaSnap.exists) throw new functions.https.HttpsError('not-found', 'Mesa não encontrada.');
    const mData = mesaSnap.data() || {};
    if (mData.ativa === true && mData.statusEstrutural !== 'inativa' &&
        typeof mData.qrCredencialHash === 'string' && mData.qrCredencialHash.length === 64) {
      resultado = { sucesso: true, idempotente: true, restauranteId: restDoc.id, mesa: mesaNormalizada.numero };
      return;
    }
    if (mData.statusEstrutural !== 'inativa' && mData.ativa !== false) {
      throw new functions.https.HttpsError('failed-precondition', 'Somente mesas desativadas permanentemente podem usar este fluxo de reativação.');
    }

    const comandasSnap = await t.get(mesaRef.collection('comandas_abertas').limit(51));
    if (comandasSnap.size > 50) {
      throw new functions.https.HttpsError('failed-precondition', 'Mesa excede o limite seguro de 50 comandas para reativação.');
    }
    const temComandaAtiva = comandasSnap.docs.some((d) => {
      const c = d.data() || {};
      return c.status !== 'pago' || c.arquivada !== true || !c.pagoEm;
    });
    if (temComandaAtiva) {
      throw new functions.https.HttpsError('failed-precondition', 'Não é possível reativar mesa com comanda pendente ou sem baixa financeira.');
    }

    const valoresMesa = Array.from(new Set([
      mesaNormalizada.numero, mesaStr, String(mesa).trim(),
    ]));
    const consultasKds = [];
    for (const campo of ['mesa', 'numeroMesa']) {
      for (const valor of valoresMesa) {
        consultasKds.push(t.get(
          restDoc.ref.collection('kds_tickets').where(campo, '==', valor).limit(51)
        ));
      }
    }
    const resultadosKds = await Promise.all(consultasKds);
    if (resultadosKds.some((snap) => snap.size > 50)) {
      throw new functions.https.HttpsError('failed-precondition', 'Mesa excede o limite seguro de tickets KDS para reativação.');
    }
    const ticketsUnicos = new Map();
    resultadosKds.forEach((snap) => snap.docs.forEach((d) => ticketsUnicos.set(d.id, d)));
    const temTicketAtivo = Array.from(ticketsUnicos.values()).some((d) => {
      const status = String((d.data() || {}).status || '').toLowerCase();
      return !['entregue', 'cancelado', 'estornado'].includes(status);
    });
    if (temTicketAtivo) {
      throw new functions.https.HttpsError('failed-precondition', 'Não é possível reativar mesa com tickets ativos no KDS.');
    }

    const versaoAtual = Number(mData.qrVersao) || 1;
    t.update(mesaRef, {
      ativa: true,
      statusEstrutural: 'livre',
      qrCredencialHash,
      qrCredencial: admin.firestore.FieldValue.delete(),
      qrVersao: versaoAtual + 1,
      reativadaEm: agoraServer,
      reativadaPorUid: authUid,
      atualizadoEm: agoraServer,
    });
    resultado = {
      sucesso: true,
      idempotente: false,
      restauranteId: restDoc.id,
      slug: String(restData.slug || restDoc.id),
      mesa: mesaNormalizada.numero,
      qrVersao: versaoAtual + 1,
      qrCredencial,
    };
  });
  return resultado;
}

exports.reativarMesaBackend = functions.https.onCall(async (data, context) => {
  return executarReativarMesa(getDb(), context.auth?.uid, context.auth?.token, data);
});


// Mantém um espelho público minimizado do restaurante. O documento raiz permanece privado.
// Somente campos explicitamente permitidos são copiados; nunca replica ownerId, plano,
// licença, limites, dados de equipe, PINs, QR ou configurações financeiras privadas.
function montarPerfilPublicoRestaurante(restauranteId, data) {
  const cfg = data.configuracoes || {};
  const configuracoes = {};
  for (const key of ['corPrimaria', 'tema', 'logoUrl', 'capaUrl', 'modoOperacao', 'modoFilaKds', 'taxaServico']) {
    if (cfg[key] !== undefined) configuracoes[key] = cfg[key];
  }
  if (cfg.selfService && typeof cfg.selfService === 'object') {
    configuracoes.selfService = normalizarConfigSelfService(cfg.selfService);
  }
  // Chave Pix é divulgada apenas quando explicitamente ativa e com campos mínimos.
  const tipoChavePix = String(cfg.pixConfig?.tipoChave || '').toLowerCase();
  const chavePix = String(cfg.pixConfig?.chave || '').trim();
  if (cfg.pixConfig?.ativo === true
      && ['cpf', 'cnpj', 'telefone', 'email', 'aleatoria'].includes(tipoChavePix)
      && chavePix.length > 0 && chavePix.length <= 256) {
    configuracoes.pixConfig = {
      chave: chavePix,
      tipoChave: tipoChavePix,
      beneficiario: String(cfg.pixConfig.beneficiario || '').slice(0, 25),
      cidade: String(cfg.pixConfig.cidade || '').slice(0, 15),
      ativo: true,
    };
  }
  const whatsappLimpo = typeof data.whatsapp === 'string' ? data.whatsapp.trim() : '';
  return {
    restauranteId,
    slug: String(data.slug || restauranteId),
    nome: String(data.nome || 'Restaurante'),
    especializacao: normalizarEspecializacao(data.especializacao),
    ...(whatsappLimpo ? { whatsapp: whatsappLimpo } : {}),
    suspenso: data.suspenso === true || cfg.suspenso === true,
    configuracoes,
    atualizadoEm: admin.firestore.FieldValue.serverTimestamp(),
  };
}

async function executarSincronizarPerfilPublicoRestaurante(firestoreDb, restauranteId, data, sourceUpdatedAt) {
  const publicRef = firestoreDb.collection('restaurantes_publicos').doc(restauranteId);
  const versaoOrigem = String(sourceUpdatedAt || new Date().toISOString());
  return firestoreDb.runTransaction(async (t) => {
    const publicSnap = await t.get(publicRef);
    const versaoPublicada = String(publicSnap.data()?.sourceUpdatedAt || '');
    // Eventos do Firestore podem chegar fora de ordem. Nunca sobrescreve uma versão mais nova.
    if (versaoPublicada && versaoPublicada > versaoOrigem) {
      return { sucesso: true, ignorado: true, motivo: 'evento_obsoleto' };
    }
    if (!data) {
      if (publicSnap.exists) t.delete(publicRef);
      return { sucesso: true, removido: true };
    }
    const versaoCardapioAtual = publicSnap.data()?.cardapioAtualizadoEm;
    t.set(publicRef, {
      ...montarPerfilPublicoRestaurante(restauranteId, data),
      ...(versaoCardapioAtual ? { cardapioAtualizadoEm: versaoCardapioAtual } : {}),
      sourceUpdatedAt: versaoOrigem,
    }, { merge: false });
    return { sucesso: true, removido: false };
  });
}

async function executarSincronizarVersaoCardapioPublico(firestoreDb, restauranteId, sourceUpdatedAt) {
  const idLimpo = String(restauranteId || '').trim();
  if (!idLimpo) {
    return { sucesso: true, ignorado: true, motivo: 'restaurante_invalido' };
  }
  const publicRef = firestoreDb.collection('restaurantes_publicos').doc(idLimpo);
  const versaoCardapio = String(sourceUpdatedAt || new Date().toISOString());

  return firestoreDb.runTransaction(async (t) => {
    const publicSnap = await t.get(publicRef);
    if (!publicSnap.exists) {
      return { sucesso: true, ignorado: true, motivo: 'perfil_publico_ausente' };
    }
    const versaoAtual = String(publicSnap.data()?.cardapioAtualizadoEm || '');
    if (versaoAtual && versaoAtual >= versaoCardapio) {
      return { sucesso: true, ignorado: true, motivo: 'evento_obsoleto' };
    }
    t.set(publicRef, { cardapioAtualizadoEm: versaoCardapio }, { merge: true });
    return { sucesso: true, atualizado: true, cardapioAtualizadoEm: versaoCardapio };
  });
}

exports.sincronizarPerfilPublicoRestaurante = onDocumentWritten({
  document: 'restaurantes/{restauranteId}',
  database: 'mayamenu-bd',
  region: 'us-central1',
  retry: true,
}, async (event) => {
  const after = event.data?.after;
  const restauranteId = event.params.restauranteId;
  const sourceUpdatedAt = after?.exists && after.updateTime
    ? after.updateTime.toDate().toISOString()
    : event.time;
  return executarSincronizarPerfilPublicoRestaurante(
    getDb(),
    restauranteId,
    after?.exists ? after.data() : null,
    sourceUpdatedAt
  );
});

exports.sincronizarVersaoCardapioPublico = onDocumentWritten({
  document: 'restaurantes/{restauranteId}/cardapio/{itemId}',
  database: 'mayamenu-bd',
  region: 'us-central1',
  retry: true,
}, async (event) => {
  const after = event.data?.after;
  const restauranteId = event.params.restauranteId;
  const sourceUpdatedAt = after?.exists && after.updateTime
    ? after.updateTime.toDate().toISOString()
    : event.time;
  return executarSincronizarVersaoCardapioPublico(
    getDb(),
    restauranteId,
    sourceUpdatedAt
  );
});

exports.validarCriacaoMesaPlano = onDocumentCreated({
  document: 'restaurantes/{restId}/mesas/{mesaId}',
  database: 'mayamenu-bd',
  region: 'us-central1',
  retry: true,
}, async (event) => {
  if (!event.data) return null;
  const permitida = await executarValidarCriacaoMesaPlano(getDb(), event.params.restId, event.data.ref);
  if (!permitida) {
    console.warn('[Comercial] Mesa removida após validação do plano:', event.params.restId, event.params.mesaId);
  }
  return null;
});

exports.expirarAvaliacoesComerciais = onSchedule({
  schedule: 'every 15 minutes',
  timeZone: 'UTC',
  region: 'us-central1',
  timeoutSeconds: 300,
  memory: '512MiB',
  maxInstances: 1,
}, async () => {
  const resultado = await executarExpirarAvaliacoesComerciais(getDb());
  if (resultado.expiradas > 0) {
    console.info('[Comercial] Avaliações expiradas processadas:', resultado);
  }
  return resultado;
});

exports._internal = {
  normalizarMesaIdentificador,
  assinaturaComercialVigente,
  validarLimiteMesaLicenciado,
  validarAcessoOperacionalPlano,
  executarExpirarAvaliacoesComerciais,
  executarValidarCriacaoMesaPlano,
  executarAtivarInstancia,
  validarMembroEquipeParaLogin,
  executarLoginComPin,
  executarGerenciarQrAcessoSetor,
  executarLoginComQrSetor,
  executarSincronizarVersaoCardapioPublico,
  getMesaTokenSecret,
  verificarMesaToken,
  assinarCodigoComandaSelfService,
  decodificarEVerificarCodigoComandaQr,
  validarModificadoresServidor,
  normalizarEspecializacao,
  validarPerfilOperacionalParaEspecializacao,
  validarECalcularComposicaoServidor,
  classificarRoteamentoItensPedido,
  executarGarantirCredencialMesa,
  executarCriacaoPedidoCliente,
  executarEmissaoSessaoMesa,
  executarLancamentoPedidoGarcom,
  executarAbrirSessaoSelfService,
  executarLancamentoSelfService,
  executarDefinirTaxaServicoMesa,
  executarFecharComanda,
  executarCancelarPedido,
  executarLiberarMesa,
  executarDesativarMesa,
  executarReativarMesa,
  executarChamarGarcom,
  executarValidarCodigoAtivacao,
  executarValidarCodigoAtivacaoComRateLimit,
  executarAutenticarPatrocinador,
  executarValidarSessaoPatrocinador,
  executarCadastrarPatrocinadorSuperadmin,
  validarCnpjBasico,
  executarCriarLoteLicencasB2BSuperadmin,
  criarClaimsSessaoPatrocinador,
  executarAtivarInstancia,
  executarAtivarPatrocinio,
  normalizarCategoriaPatrocinio,
  executarProcessarSelloutOutbox,
  executarSincronizarPerfilPublicoRestaurante,
  montarPerfilPublicoRestaurante,
  validarAssinaturaMercadoPago,
  validarPagamentoPro,
  executarProcessarPagamentoProAprovado,
  executarProcessarEstornoPagamentoPro,
  executarCriarPreferenciaProBackend,
  executarConfirmarPagamentoProBackend,
  executarMercadoPagoWebhook,
  marcarTentativaPagamentoRevisao,
  limitarCriacaoPreferenciaPro,
  limitarConfirmacaoPagamentoPro,
  executarTransferirMesaCliente,
};

exports.cancelarPedidoBackend = functions.https.onCall(async (data, context) => {
  return executarCancelarPedido(getDb(), context.auth?.uid, context.auth?.token, data);
});

/**
 * Webhook HTTPS legado para Pix (DESCONTINUADO por segurança).
 * Responde 410 Gone. O fluxo de pagamento ativo e seguro é processado via Mercado Pago Webhook oficial.
 */
const mercadoPagoCheckoutRuntime = functions.runWith({
  secrets: ['MERCADO_PAGO_ACCESS_TOKEN'],
});
const mercadoPagoWebhookRuntime = functions.runWith({
  secrets: ['MERCADO_PAGO_ACCESS_TOKEN', 'MERCADO_PAGO_WEBHOOK_SECRET'],
});

exports.criarPreferenciaProBackend = mercadoPagoCheckoutRuntime.https.onCall(async (data, context) => {
  return executarCriarPreferenciaProBackend(getDb(), context.auth, data);
});

exports.confirmarPagamentoProBackend = mercadoPagoCheckoutRuntime.https.onCall(async (data, context) => {
  return executarConfirmarPagamentoProBackend(getDb(), context.auth, data);
});

exports.mercadoPagoWebhook = mercadoPagoWebhookRuntime.https.onRequest(async (req, res) => {
  return executarMercadoPagoWebhook(getDb(), req, res);
});

/**
 * Transferência atômica de mesa pelo cliente ("só solta o galho quando estiver seguro no outro").
 * Move comanda, pedidos e kds_tickets ativos da mesa de origem para a mesa de destino.
 */
const MAX_ESCRITAS_TRANSFERENCIA = 450;

async function executarTransferirMesaCliente(firestoreDb, authUid, data) {
  if (!authUid) {
    throw new functions.https.HttpsError('unauthenticated', 'Autenticação necessária.');
  }

  const restauranteId = normalizarIdDocumentoOperacional(
    data && data.restauranteId,
    'Estabelecimento'
  );
  const mesaOrigemNorm = normalizarMesaIdentificador(data && data.mesaOrigem);
  const mesaDestinoNorm = normalizarMesaIdentificador(data && data.mesaDestino);
  const qrCredencial = typeof (data && data.qrCredencial) === 'string'
    ? data.qrCredencial.trim()
    : '';

  if (mesaOrigemNorm.mesaId === mesaDestinoNorm.mesaId) {
    return { ok: true, mesaDestino: mesaDestinoNorm.numero, transferida: false };
  }

  const restDoc = await resolverRestDoc(firestoreDb, restauranteId);
  const restData = restDoc.data() || {};
  if (restData.suspenso === true || restData.configuracoes?.suspenso === true) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Estabelecimento temporariamente suspenso para novas operações.'
    );
  }
  validarLimiteMesaLicenciado(restData, mesaDestinoNorm.numero);

  const mesaOrigemRef = restDoc.ref.collection('mesas').doc(mesaOrigemNorm.mesaId);
  const mesaDestinoRef = restDoc.ref.collection('mesas').doc(mesaDestinoNorm.mesaId);
  const comandaOrigemRef = mesaOrigemRef.collection('comandas_abertas').doc(authUid);
  const comandaDestinoRef = mesaDestinoRef.collection('comandas_abertas').doc(authUid);

  let transferida = false;
  await firestoreDb.runTransaction(async (tx) => {
    const [mesaDestinoSnap, comandaOrigemSnap, comandaDestinoSnap] = await Promise.all([
      tx.get(mesaDestinoRef),
      tx.get(comandaOrigemRef),
      tx.get(comandaDestinoRef),
    ]);

    if (!mesaDestinoSnap.exists) {
      throw new functions.https.HttpsError('not-found', 'Mesa de destino não encontrada.');
    }
    const mDest = mesaDestinoSnap.data() || {};
    if (mDest.ativa !== true || ['inativa', 'bloqueada', 'reservada'].includes(mDest.statusEstrutural)) {
      throw new functions.https.HttpsError('failed-precondition', 'Mesa de destino indisponível para transferência.');
    }

    // Exige credencial QR válida sempre que a mesa de destino possuir hash cadastrado
    const hashEsperado = typeof mDest.qrCredencialHash === 'string' ? mDest.qrCredencialHash.trim() : '';
    if (hashEsperado.length > 0) {
      if (!qrCredencial) {
        throw new functions.https.HttpsError(
          'permission-denied',
          'Escaneie o QR Code válido da mesa de destino para concluir a transferência.'
        );
      }
      const recebido = hashQrCredencial(qrCredencial);
      if (!compararSegredoConstante(recebido, hashEsperado)) {
        throw new functions.https.HttpsError(
          'permission-denied',
          'QR Code da mesa de destino inválido ou expirado.'
        );
      }
    }

    if (!comandaOrigemSnap.exists) {
      return;
    }
    const cData = comandaOrigemSnap.data() || {};
    if (cData.arquivada === true || cData.status === 'pago') {
      return;
    }
    if (comandaDestinoSnap.exists && (comandaDestinoSnap.data() || {}).arquivada !== true) {
      throw new functions.https.HttpsError('failed-precondition', 'Já existe uma comanda ativa sua na mesa de destino.');
    }

    const [pedidosOrigemSnap, pedidosDestinoStaleSnap] = await Promise.all([
      tx.get(comandaOrigemRef.collection('pedidos')),
      comandaDestinoSnap.exists
        ? tx.get(comandaDestinoRef.collection('pedidos'))
        : Promise.resolve({ docs: [] }),
    ]);

    const kdsRefs = pedidosOrigemSnap.docs.map((pDoc) =>
      restDoc.ref.collection('kds_tickets').doc(pDoc.id)
    );
    let kdsSnaps = [];
    if (kdsRefs.length > 0) {
      if (typeof tx.getAll === 'function') {
        kdsSnaps = await tx.getAll(...kdsRefs);
      } else {
        kdsSnaps = await Promise.all(kdsRefs.map((ref) => tx.get(ref)));
      }
    }

    const kdsExistentes = kdsSnaps.filter((s) => s && s.exists);
    const totalEscritas =
      2 + // set comandaDestino + delete comandaOrigem
      pedidosDestinoStaleSnap.docs.length +
      pedidosOrigemSnap.docs.length * 2 + // set destino + delete origem
      kdsExistentes.length +
      (mDest.statusEstrutural === 'livre' || !mDest.statusEstrutural ? 1 : 0);

    if (totalEscritas > MAX_ESCRITAS_TRANSFERENCIA) {
      throw new functions.https.HttpsError(
        'failed-precondition',
        'A comanda possui muitos lançamentos para transferência automática. Solicite apoio ao garçom.'
      );
    }

    const agora = admin.firestore.FieldValue.serverTimestamp();

    // Limpa eventuais pedidos residuais de uma visita anterior arquivada na mesa de destino
    pedidosDestinoStaleSnap.docs.forEach((staleDoc) => {
      tx.delete(staleDoc.ref);
    });

    tx.set(comandaDestinoRef, {
      ...cData,
      arquivada: false,
      mesa: mesaDestinoNorm.numero,
      numeroMesa: mesaDestinoNorm.numero,
      atualizadoEm: agora,
    });
    tx.delete(comandaOrigemRef);

    pedidosOrigemSnap.docs.forEach((pDoc, idx) => {
      const pData = pDoc.data() || {};
      const novoPedidoRef = comandaDestinoRef.collection('pedidos').doc(pDoc.id);
      tx.set(novoPedidoRef, {
        ...pData,
        mesa: mesaDestinoNorm.numero,
        numeroMesa: mesaDestinoNorm.numero,
        atualizadoEm: agora,
      });
      tx.delete(pDoc.ref);
      const kdsSnap = kdsSnaps[idx];
      if (kdsSnap && kdsSnap.exists) {
        tx.update(kdsRefs[idx], {
          mesa: mesaDestinoNorm.numero,
          numeroMesa: mesaDestinoNorm.numero,
          pedidoRefPath: novoPedidoRef.path,
          atualizadoEm: agora,
        });
      }
    });

    if (mDest.statusEstrutural === 'livre' || !mDest.statusEstrutural) {
      tx.update(mesaDestinoRef, { statusEstrutural: 'ocupada', atualizadoEm: agora });
    }
    transferida = true;
  });

  return { ok: true, mesaDestino: mesaDestinoNorm.numero, transferida };
}

exports.transferirMesaCliente = functions.https.onCall(async (data, context) => {
  return executarTransferirMesaCliente(getDb(), context.auth && context.auth.uid, data);
});



