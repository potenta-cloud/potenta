# Potenta · Revisión comercial

Aplicativo web estático (HTML + CSS + JavaScript, sin dependencias) para revisar la gestión comercial con datos
de SAP: facturación, cumplimiento de metas por asesor, empresa, región, proceso y cartera, cotizaciones, ventas por
marca y principales clientes. Se puede descargar en PDF.

Los datos se actualizan con el sincronizador de SAP (corre en una computadora de la empresa) o, a mano, desde
**Menú → Actualizar comercial desde Excel…**. La app revisa si hay datos nuevos al volver a la pestaña y cada 40
segundos, leyendo directo de la API de GitHub (si GitHub limita las consultas, usa la copia de GitHub Pages, que
puede tardar unos minutos más).

La pestaña **HubSpot** mide la gestión de los negocios: conversión a Pedido / Facturación desde cada etapa del
pipeline, por propietario y por copropietario (campo `usuario_personalizado`), con filtros de periodo (fecha de
creación del negocio). Los negocios los trae el sincronizador con un token de una App privada de HubSpot de solo
lectura. Cada asesor ve solo los negocios donde es propietario o copropietario.

## Publicar en GitHub Pages

Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.

## Inicio de sesión y datos cifrados

La app pide **usuario y contraseña**. No hay servidor: `comercial.enc.json` guarda los datos de SAP cifrados
con una llave aleatoria (AES-256-GCM) y, por cada usuario, esa llave cifrada con su contraseña
(PBKDF2-SHA256, 600.000 iteraciones). Sin un usuario válido los datos son ilegibles. Los nombres de usuario y
sus roles van dentro de la parte cifrada; afuera solo hay un identificador (hash) por usuario.

- **Administrador**: ve todo, gestiona usuarios (**Menú → Usuarios**) y actualiza datos desde Excel.
- **Lector**: consulta todo.
- **Asesor**: se vincula a un asesor de SAP y solo ve sus propias ventas, metas, cotizaciones y productos.
  Su porción de datos va cifrada con una llave distinta; su contraseña no abre la parte general.
  Pasar a alguien de Lector a Asesor (o al revés) exige una contraseña nueva. Si antes era Lector, las
  versiones anteriores del archivo en el historial de Git siguen siendo legibles con su contraseña anterior.

Los cambios (usuarios o datos) se publican en GitHub con un token *fine-grained* del administrador con permiso
**Contents: Read and write** solo sobre este repositorio. El token se guarda únicamente en su navegador.

**Quitar acceso**: impide que esa persona vuelva a iniciar sesión. Ten en cuenta que las versiones anteriores del
archivo siguen en el historial de Git, cifradas con su llave antigua: alguien que ya tuvo acceso podría leer los
datos que existían mientras tenía acceso, pero no los que se publiquen después de crear una llave nueva.

### Actualizar desde Excel

En la app: **Menú → Actualizar comercial desde Excel…** (solo administradores).

1. Sube `DATOS_SAP.xlsx` (Hoja11: facturas, Hoja2: productos) e `Indicadores.xlsx` (Hoja2: cotizaciones).
   Las hojas y columnas se detectan solas y se pueden corregir.
2. Ajusta las metas mensuales si cambiaron.
3. Pulsa **Publicar en GitHub**.

Los Excel se leen y se cifran en el navegador; a GitHub solo llega `comercial.enc.json` cifrado.
El lector de Excel es [SheetJS](https://sheetjs.com) (`vendor/xlsx.full.min.js`, licencia Apache 2.0).

### Desde la línea de comandos

Crea el archivo desde cero con un único administrador (con los JSON en una carpeta fuera del repositorio):

```bash
POTENTA_USUARIO='admin' POTENTA_CLAVE='la-contraseña' node herramientas/cifrar-datos.mjs /ruta/a/carpeta comercial.enc.json
```
