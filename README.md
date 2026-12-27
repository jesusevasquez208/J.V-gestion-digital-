# J.V Gestion Digital

Aplicación web instalable para PC (**PWA**, también usable desde teléfonos activando *Sitio para computadora*) diseñada para gestión de inventario, punto de venta (POS), conversión de divisas **USD / Bs** a tasa oficial **BCV** y exportación de reportes **PDF**, con **cuentas independientes en la nube** mediante Firebase Authentication y Cloud Firestore.

## Características principales

- **Cuentas independientes y aisladas:** Inicio de sesión con **Google** o con **Correo y contraseña** (registro, acceso y recuperación de clave). Cada cuenta tiene su propio espacio privado bajo `/users/{uid}` en Firestore.
- **Resumen (Dashboard):** KPIs exactos de inventario (incluyendo corrección para stock `0`), ganancia potencial, ventas del día y actividad reciente.
- **Productos:** Vista dual **Tabla / Tarjetas**, búsqueda instantánea, filtros por categoría, ordenamiento, precios duales USD/Bs sincronizados, vista previa de margen y ajuste rápido de stock.
- **Categorías:** CRUD completo con 11 categorías predeterminadas, paleta de 15 colores y reasignación automática a *Otros* al eliminar.
- **Dólar BCV:** Conversor bidireccional USD ↔ Bs, montos rápidos, tabla de referencia, consulta automática con respaldo y tasa manual.
- **Punto de Venta (POS):** Modal de dos columnas optimizado para PC con lectura automática de código de barras USB/HID, validación de stock y 3 métodos de pago (*Efectivo USD*, *Efectivo Bolívares*, *Punto de Venta*).
- **Resumen del Día y PDF:** Cierre diario en hora local, consulta por fechas anteriores, descarga directa de **PDF del día** y **PDF completo** desde Configuración.
- **Respaldo JSON compatible:** Exporta e importa respaldos `.json` (compatible con el archivo HTML anterior `jv_gestion_digital_v3`).
- **Selector de tema Oscuro / Claro** y modo sin conexión con aviso visual.

## Activar Correo y Contraseña en Firebase Console

Google Sign-In viene configurado automáticamente. Para habilitar también el registro e inicio de sesión con **Correo y contraseña**:

1. Abre [Firebase Console](https://console.firebase.google.com/) y selecciona tu proyecto.
2. Ve a **Authentication → Sign-in method**.
3. Activa el proveedor **Email/Password** y guarda los cambios.
4. *(Opcional)* Si deseas que una misma dirección de correo pueda tener dos cuentas totalmente separadas (una entrando por Google y otra entrando con correo y contraseña), en **Authentication → Settings → User account linking** selecciona *"Create multiple accounts for each identity provider"*.

## Desarrollo local

```bash
npm install
npm run dev
```

Abre `http://localhost:3000` en tu navegador.

## Instalar como app en PC

En Chrome o Microsoft Edge, abre la aplicación y pulsa **Instalar en este equipo** desde **Configuración** (o el icono de instalación en la barra de direcciones) para abrirla en su propia ventana de escritorio.

## Subir a GitHub

Cuando estés conforme con la aplicación:

```bash
git init
git add .
git commit -m "J.V Gestion Digital - Version multi-cuenta para PC"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPOSITORIO.git
git push -u origin main
```

> **Nota:** Para publicar el sitio estático (`dist/`) en GitHub Pages o Vercel, ejecuta `npm run build` y publica la carpeta `dist/`. La app incluye respaldo directo del navegador para la tasa BCV cuando no hay servidor Express activo.

## Empaquetado opcional como `.exe` (Windows)

Si en el futuro deseas un instalador `.exe` nativo de Windows, puedes añadir **Electron** o **Tauri** sobre la carpeta compilada `dist/` en tu repositorio de GitHub.
