# Especificación de Seguridad — J.V Gestion Digital

## Invariantes de Datos
1. Aislamiento absoluto por cuenta: un usuario autenticado con `uid = A` jamás puede leer, listar, crear, actualizar ni eliminar documentos bajo `/users/B` ni ninguna de sus subcolecciones (solo la cuenta principal verificada `jesusevasquez208@gmail.com` puede leer perfiles y gestionar estados de acceso).
2. Integridad de rol administrador: `isAdmin()` exige estrictamente `request.auth.token.email == 'jesusevasquez208@gmail.com' && request.auth.token.email_verified == true`.
3. Anti auto-asignación de acceso: ningún usuario normal puede crear su perfil con `accessStatus: 'active'` ni `isUnlimited: true`; siempre nace en `pending_code`.
4. Límite de prueba de 24 horas verificado por servidor: al activar un código de 5 dígitos válido y activo, Firestore exige `accessStatus == 'trial'`, `codeActivatedAt == request.time`, y `expiresAt <= request.time + 24h (+5m tolerancia reloj)`.
5. Control real de vencimiento y suspensión: todas las subcolecciones (`categories`, `products`, `dailyLog`) exigen que el perfil padre tenga `accessStatus in ['trial', 'active']` y `(isUnlimited == true || expiresAt > request.time)`, o bien `isAdmin()`.
6. Códigos de 5 dígitos protegidos: solo el administrador puede listar, crear, revocar o eliminar códigos; los clientes únicamente pueden consultar un código exacto (`get`) y actualizar su uso de forma atómica junto con su propia activación (`getAfter`).
7. Bitácora inmutable de activaciones: `/codeRedemptions` solo permite `create` atómico junto con la activación real del usuario y nunca permite `update`.
8. Integridad de propietario, campos estrictos (`hasAll` + `hasOnly` + `affectedKeys().hasOnly(...)`) y marcas temporales `request.time`.

## Payloads de Prueba (Dirty Dozen)
1. Usuario normal intentando crear `/users/uid` con `accessStatus: 'active'` o `isUnlimited: true` → `PERMISSION_DENIED`.
2. Usuario no verificado intentando suplantar correo `jesusevasquez208@gmail.com` con `email_verified: false` → `PERMISSION_DENIED`.
3. Usuario normal intentando extender su propio `expiresAt` o cambiar `accessStatus` a `'active'` → `PERMISSION_DENIED`.
4. Usuario normal intentando auto-activarse con `expiresAt` mayor a 24 horas → `PERMISSION_DENIED`.
5. Usuario normal intentando auto-activarse con un código inexistente o con `isActive: false` → `PERMISSION_DENIED`.
6. Usuario normal intentando reutilizar un código `single_use` ya consumido → `PERMISSION_DENIED`.
7. Usuario suspendido o vencido intentando leer o crear productos en `/users/uid/products` → `PERMISSION_DENIED`.
8. Usuario normal intentando listar `/users` o `/activationCodes` o `/codeRedemptions` → `PERMISSION_DENIED`.
9. Usuario normal intentando crear un registro falso en `/codeRedemptions` sin activar su cuenta en el mismo lote → `PERMISSION_DENIED`.
10. Usuario normal intentando modificar `/platformConfig/support` → `PERMISSION_DENIED`.
11. Creación de producto con `ownerUid` falsificado, campo sombra o `priceUSD: -10` → `PERMISSION_DENIED`.
12. Creación de código de activación con formato distinto a `^[0-9]{5}$` → `PERMISSION_DENIED`.
