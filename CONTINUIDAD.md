# Continuidad

- Fecha: 6 de noviembre de 2026.
- Objetivo: añadir margen seleccionable, importes y conceptos libres, precio
  manual por m² y presupuestos interno y para cliente.
- Rama: `feat/presupuestos-margen-conceptos`, basada en `main` (`a25a2e1`), que
  contiene correcciones posteriores a `rediseno`. El usuario autorizó publicar
  con «publica» y se integró la PR #34 en `main` (`2491599`).
  No existen instrucciones `AGENTS.md` en el repositorio clonado.
- Último commit al redactar: `2491599` (integración de la PR #34). Commits de
  implementación: `1b42c6e` y `eec7c9f`; revisión desplegada del Worker: `d19b913`.
  Este resumen se guarda después en un commit documental; consultar `git log -1`.
- Terminado:
  - Margen por presupuesto: sobre coste (`coste × (1 + porcentaje / 100)`) o
    sobre venta sin IVA (`coste / (1 - porcentaje / 100)`, inferior al 100 %).
    Se aplica a vidrio, cantos, energía y conceptos adicionales antes del IVA.
  - Importe y descripción adicionales por línea de vidrio, integrados en su
    precio o mostrados como concepto separado. El importe es por toda la línea,
    no por pieza. Los totales no cambian al cambiar la presentación.
  - Conceptos libres independientes con descripción e importe de coste sin IVA;
    permiten presupuestos sin vidrio, medidas ni tarifa. Para ello añadir el
    concepto y eliminar la línea inicial de vidrio.
  - Precio manual por m² conservado y etiquetado como editable sin tarifa.
  - PDF interno con costes y margen; PDF de cliente y WhatsApp con precios de
    venta y conceptos separados elegidos, sin costes ni margen interno.
  - Guardado, reapertura y duplicado conservan las nuevas opciones. Los
    presupuestos antiguos mantienen su cálculo y redondeo anterior.
  - `worker/data.js` admite y valida los nuevos campos y las líneas libres;
    era necesario porque el servidor exigía medidas a todas las líneas.
    No se han modificado `auth.js`, `storage.js`, `worker/security.js` ni datos reales.
- Pruebas: `npm test`, 36 aprobadas; `npx prettier --check .`, correcto;
  `git diff --check`, correcto. Navegador completo correcto, con servidor local
  simulado y base de datos en memoria, sin acceder a datos reales.
  Comprobados 390, 768, 1024 y 1440 px, totales, ambos márgenes, validaciones,
  textos escapados, PDF interno/cliente, WhatsApp, guardado, recarga y duplicado.
  Capturas locales ignoradas en `test-results/presupuesto-*.png`.
- Navegador: usar `PLAYWRIGHT_MODULE_PATH=/opt/codex/cua_node/lib/node_modules/playwright
CHROMIUM_PATH=/usr/bin/chromium npm run test:browser` (en una sola línea).
- Cambios sin commit: ninguno tras el commit de este documento.
- GitHub: PR #34 integrada en `main`. La rama de la tarea se conserva y se
  actualiza con este documento; no se ha modificado `rediseno`.
- Publicación autorizada y realizada:
  - Worker desplegado primero desde `d19b913`: ejecución `42226140393`, correcta.
    Conserva los secretos y las rutas privadas rechazan acceso sin sesión (401).
  - Interfaz integrada en `main` (`2491599`): ejecución Pages `42226295611`,
    correcta. En la URL pública se han comprobado los controles de margen,
    conceptos libres y PDF interno. Sin pruebas que modifiquen datos reales.
  - URL: https://paanser.github.io/vidres-sosa-gestion/
  - Este commit documental activa otra publicación; comprobar su ejecución y
    `version.json` al finalizar. Los cambios funcionales ya están publicados.
- Configuración pendiente: Pages está en modo `legacy` (rama `main`, raíz),
  además del workflow `pages.yml`. El intento de cambiar a `workflow` mediante
  la API fue rechazado con 403; no se cambió esa configuración. Se canceló la
  ejecución paralela `42226294420` para evitar sobrescribir el artefacto versionado.
  Tras cada push a `main`, hasta corregir la configuración, cancelar el flujo
  automático «pages build and deployment» y comprobar que el de `pages.yml`
  termina correctamente y `version.json` coincide con el SHA publicado.
- Siguiente paso: en Settings → Pages → Build and deployment → Source, elegir
  GitHub Actions con una cuenta o integración que tenga permiso para cambiar
  Pages. La publicación actual se completa mediante el workflow del repositorio.
- El rediseño anterior no se ha retomado. Sigue vigente la parada obligatoria
  después del paso 2 antes de iniciar el paso 3.

- Fecha: 2026-11-06 · Tarea: selección Reuglass e incremento solo del vidrio.
- Causa: autocompletado por nombre sin selector de tarifa; margen global sobre todos los costes y dos fórmulas en pantalla.
- Solución: selector por identificador con nombre/precio; un único incremento del vidrio, sin margen en mano de obra, cantos, energía ni extras. Presupuestos anteriores conservan su fórmula hasta editar, con aviso.
- Validación: npm test, navegador completo (390/768/1024/1440 px, Reuglass, PDF, WhatsApp y persistencia), Prettier, revisión de secretos y git diff --check correctos.
- Integración: el usuario autoriza integrar automáticamente el PR #36 en main al superar CI; la integración activa el flujo habitual de publicación del repositorio. Sin despliegue manual ni borrado de rama.

## Cambio 1 terminado · 6 de noviembre de 2026

- Objetivo: entrada en metros con tres decimales (milímetros), sin modificar
  cálculos de precios ni datos antiguos. Plan aprobado con «ok». Solo se ha
  implementado el cambio 1 del texto adjunto.
- Rama: `feature/medidas-metros-20261106`, basada en `origin/main` (`8ada9e8`).
  Último commit previo: `351eb29` (plan). Código y esta nota se guardan juntos;
  el commit final se consulta con `git log -1` o en la rama de GitHub.
- Terminado:
  - `utils.js`: parseMeters, formatMeters, formatMeasure, conversión m a cm y
    entrada compartida con errores, confirmación por encima de 6 m y ayuda en vivo.
  - `tools.js`: metros por defecto si no hay unidad configurada; conserva cm/mm.
    Al cambiar unidad conserva la unidad histórica de cotas sin metadatos en
    el campo opcional legacyDimensionUnit. No se migran ni convierten sus valores.
  - `quotes.js`: editor y rápido, resultados Real/Aplicada, WhatsApp y copia de
    mensaje, PDF cliente/interno. Actualiza resultados sin reconstruir campos.
    Al guardar un presupuesto antiguo conserva medidas de precisión superior
    a la mostrada si no se han editado, para no cambiar importes.
  - `job-measures.js`, `app.js`, `index.html`: piezas del parte y editor de
    mediciones; el área y el guardado usan centímetros numéricos internamente.
  - `sketch.js`: confirmación en vivo del teclado, cotas en metros, transferencia
    correcta a piezas y unidad opcional por cota para evitar reinterpretaciones.
  - Tarjetas de mediciones en `app.js` y ficha del parte en `expediente.js`:
    medidas en metros. `styles.css`: medidas de 16 px y 44 px de altura, errores.
  - `worker/data.js`: permite m y valida la unidad opcional de las cotas;
    `backup.js`: valida esa unidad sin cambiar el formato de copias.
- Sin cambios en calculations.js (calc, totals y quoteDetails conservados),
  auth.js, storage.js, claves existentes, seguridad ni CSP. Sin recursos públicos
  nuevos: no hacen falta cambios en sw.js, loader.js ni pages.yml.
- Pruebas: npm test, 41 aprobadas y 0 fallos; cinco pruebas nuevas en
  tests/meters.test.cjs cubren los ejemplos solicitados, errores, formatos,
  confirmación, round6, importes antiguos y validación de unidades del servidor.
  npx prettier --check ., correcto con la versión instalada del lockfile.
  git diff --check, correcto.
- Navegador: npm run test:browser con las variables documentadas arriba, correcto.
  Nuevo scripts/check-meters-browser.cjs, invocado por check-browser.cjs;
  check-quotes-browser.cjs adapta medidas de prueba a m. Comprobados foco y campo
  estable, errores, confirmación rechazada, cálculo sin conexión, guardado,
  reapertura de antiguos, cm/mm/m, WhatsApp, PDF, rápido, piezas, cotas y edición
  de mediciones. Servidor simulado y SQLite en memoria; sin datos reales.
  Anchuras: 390, 768, 1024 y 1440 px, sin desbordamiento. Capturas locales
  ignoradas en test-results/medidas-\*.png; revisadas visualmente móvil/escritorio.
- Cambios sin commit: ninguno tras el commit conjunto de código y continuidad.
- GitHub: se sube únicamente la rama de la tarea y se comprueba el SHA remoto.
  No se ha fusionado ni publicado este cambio; main permanece en 8ada9e8.
- Publicación pendiente: cuando el usuario la autorice, desplegar primero el
  Worker que admite m y después la interfaz; el Worker publicado todavía solo
  admite cm/mm en Ajustes. Respetar el problema de Pages descrito arriba.
- Siguiente paso: entregar el cambio 1 y esperar indicación expresa antes del
  cambio 2 (peso y energía por kg). No retomar el rediseño ni publicar por iniciativa
  propia. Pendientes cambios 2, 3 y 4 del texto adjunto.

## Publicación conjunta autorizada · 8 de noviembre de 2026

- El usuario solicita publicar todas las mejoras terminadas pendientes del
  repositorio y confirma dejar aparte `deepseek-interfaz-presupuestos`.
- La PR #43 integra la consulta de medidas, observaciones, croquis y fotos del
  parte desde el presupuesto, y la rama pendiente
  `feature/medidas-metros-20261106`. Conserva las mejoras de PDF, cliente,
  Reuglass, doble acristalamiento y marca de agua de `main`.
- Se han revisado las ramas remotas y todas las PR. Las PR antiguas #3 y #11
  están superadas por las implementaciones posteriores ya integradas; no se
  deben fusionar sus archivos antiguos sobre la aplicación actual. Las demás
  ramas de funcionalidades publicadas se conservan como historial. La rama
  `rediseno` termina con la reversión expresa del diseño, por lo que no
  contiene una mejora terminada pendiente de publicar.
- La entrada de medidas conserva el campo y el foco al escribir, admite m,
  cm y mm, y mantiene los valores originales y los importes de presupuestos
  antiguos. El PDF del cliente conserva el diseño actual con cotas en mm;
  las pruebas verifican esa presentación y el PDF interno con medidas en m.
- Validación local de la integración: 46 pruebas de Node, navegador completo
  con Worker y SQLite simulados, Prettier y revisión de diferencias.
- Orden de publicación: ejecutar primero `cloudflare.yml` desde la rama de la
  PR para admitir metros en el servidor; después integrar la PR y comprobar
  el despliegue de Pages. Se actualiza también la versión local de recursos.

## Aluminio con dibujo · 8 de noviembre de 2026

- Petición: empezar la plantilla con dibujo recortado de fábrica, descripción e
  importe libre, costes e incremento de aluminio y vidrio calculado aparte.
- Implementado `kind: aluminum` con descripción, coste por línea, incremento
  propio y dibujo JPEG reducido guardado en el registro privado del presupuesto.
  Se conserva en guardado, reapertura, duplicado y copias; no usa URLs públicas.
- PDF cliente: dibujo, descripción y venta; interno: costes y margen añadido.
  Mensaje de WhatsApp: descripción y venta. Los vidrios siguen usando sus líneas
  y su incremento actual sin modificar presupuestos antiguos.
- Sin OCR, generación de dibujos ni recortador: se sube el dibujo ya recortado.
  Admite JPG/PNG/WebP hasta 8 MB; límite almacenado por dibujo 60.000 caracteres,
  conjunto 350.000 por presupuesto, para respetar el tamaño del registro.
- Validación: npm test, navegador completo con Worker/SQLite simulados y datos
  ficticios, Prettier, revisión de secretos y git diff --check correctos.
  Navegador confirma subida, guardado, recarga, duplicado y PDF cliente/interno.
- Cambios locales sin publicar. Requieren desplegar Worker antes de interfaz.

## Corrección PDF sin vidrio · 8 de noviembre de 2026

- Los conceptos libres eliminan la línea inicial de vidrio vacía igual que el aluminio.
- Antes de guardar, enviar o imprimir se retiran solo los vidrios completamente
  vacíos si existen otras líneas. Los parcialmente rellenados se conservan.
- Se puede eliminar la última línea sin introducir obligatoriamente otro vidrio.
- Los errores identifican el cliente que falta o la línea y el dato a completar,
  evitando atribuir cualquier fallo a un precio no positivo.
- Regresión de navegador: conceptos solos, aluminio 560 € + 100 % (1355,20 €
  con IVA), vidrio vacío, vidrio parcial y descripción ausente.

## Descarga PDF real en móvil · 8 de noviembre de 2026

- El botón dependía de `window.print()`; con imágenes se llamaba además después
  de una promesa. No había respuesta visible si el navegador no abría impresión.
- Se sustituye por generación local de un archivo PDF con jsPDF 4.2.1 y
  AutoTable 5.0.9. Los archivos y licencias se distribuyen en vendor/,
  incluidos en loader, Service Worker y artefacto de Pages.
- Se muestra PDF preparado con Abrir PDF, Guardar PDF y Compartir PDF cuando
  el navegador admite compartir archivos. El documento interno se identifica.
- Conserva los datos elegidos para cliente y dibujos, logo, notas, condiciones,
  totales, varias páginas y numeración. Se invalidan enlaces al editar datos.
- Verificación de navegador: descarga con cabecera PDF, dibujo embebido, texto
  e importe en el archivo real y compartir un File application/pdf.
- No cambia el backend ni datos del usuario; publicación de interfaz únicamente.

## Publicación · 9 de noviembre de 2026

- SHA publicado: 28e3d05c28c20eee7eac9967f8ea595ec3f5be2f; PR #49 integrado con CI verde.
- Red/5xx conserva sesión y datos visibles; revalidación cada 30 segundos.
- Sesiones deslizantes de 30 días, renovación tras 24 h, migración 0003 y limpieza.
- Números españoles y errores de campo; margen sobre venta inferior al 100 %.
- Aluminio con desglose completo, PDF con m² facturables y año Europe/Madrid.
- Worker antes de interfaz; Pages correcto y legacy cancelado; API 401 verificado; version.json público bloqueado por proxy.

## Notas cuadradas y hora opcional · 9 de noviembre de 2026

- Dos tarjetas cuadradas por fila en móvil y escritorio, con desplazamiento
  interno para textos largos y acciones desplegadas.
- Fecha y hora de aviso independientes y opcionales. La hora se conserva al
  guardar, editar y recargar; las notas antiguas siguen siendo compatibles.
- Verificación: npm test correcto y navegador con guardado sin fecha/hora,
  edición con fecha/hora, recarga y geometría de tarjetas a 390 y 1280 px.
- Cambios locales pendientes de publicación; versión de recursos actualizada.

## Actualizar deslizando · 13 de noviembre de 2026

- Al deslizar hacia abajo desde el principio de Inicio y las listas de trabajos,
  calendario, clientes y mediciones aparece un círculo de actualización.
- Al soltar después de 80 px consulta el estado compartido y vuelve a dibujar
  los datos sin cerrar la sesión. Respeta diálogos y campos de edición.
- La lectura espera a las escrituras pendientes y recupera la revisión tras
  conflictos. Durante la consulta se bloquea temporalmente la navegación para
  evitar abrir un editor con datos antiguos. La petición caduca a los 15 s.
- Ante un fallo conserva los datos visibles y ofrece volver a intentarlo.
- Pruebas: 55 pruebas Node, formato y navegador móvil con publicación remota,
  gesto corto, fallo de red y regresiones completas de la aplicación.

## Gestión integral · 13 de noviembre de 2026

- El usuario autoriza ejecutar y publicar las seis mejoras propuestas y sus tres
  complementos: pedidos, hoja PDF, agenda semanal, cobros, cierre con firma/fotos,
  rentabilidad, avisos, plantillas y borradores de medición sin cobertura.
- `operations.js` integra la gestión con expedientes, Inicio y Calendario.
  `operations-model.js` calcula saldos en céntimos, solapamientos y avisos.
  Los campos compartidos se guardan en `trabajo.operativa`, validados en
  `worker/operations.js`; las copias existentes los conservan dentro del trabajo.
- Pedidos con selección y copia inmutable de medidas/croquis, recepción acumulada
  por pieza y edición de proveedor/referencia/entrega/instrucciones. PDF para
  proveedor con medidas de corte en mm y el mismo renderizador de croquis.
- Agenda por responsable; advertencia de solapamiento y confirmación explícita
  para guardarlo desde el planificador. El editor del parte muestra duración y
  retira confirmación previa si se cambia la planificación.
- Venta con IVA y pagos parciales; venta sin IVA separada para calcular resultado
  provisional con costes sin IVA deducible. El saldo actualiza el control cobrado
  cuando existe importe acordado. No emite facturas fiscales.
- Cierre con firma de trazos normalizados, fotos privadas y PDF local; conserva
  el estado del trabajo. Los reintentos de un cierre conservan fotos ya subidas.
- Guardar un trabajo como plantilla y aplicar una plantilla desde un nuevo parte,
  con confirmación antes de sustituir descripción/notas/especificaciones de piezas.
- Borradores explícitos en IndexedDB separados por usuario, medidas y fotos.
  Requieren iniciar sesión/abrir la app con conexión antes de trabajar sin cobertura.
  Importación manual, IDs estables, mismo expediente tras fallo parcial y borrado
  local únicamente al confirmar medidas y fotos. No se incluyen en copia del servidor.
- `VSStorage.updateValues` reutiliza la cola, revisión y tratamiento de conflictos;
  no modifica el modelo de autenticación ni las tablas de D1.
- Integradas las novedades ya publicadas de `origin/main` (`dff5cf1`): mínimo
  facturable por pieza y precio de venta por partida. No retomar rediseños antiguos.
- Pruebas: 61 de Node; batería nueva de navegador con Worker y SQLite en memoria,
  pedidos/PDF/recepciones, snapshot inmutable, cobros, costes, conflictos de agenda,
  firma/fotos, persistencia tras recarga, borradores offline y reintento tras fallo
  parcial de importación, plantillas y 390/768/1440 px. Capturas en test-results.
- Publicación autorizada: desplegar Worker desde rama primero, integrar después
  y comprobar Pages y navegador. Sigue vigente la configuración Pages legacy:
  cancelar la ejecución automática paralela, conservando el workflow pages.yml.

### Publicación y diagnóstico del backend

- PR #54: `feat/gestion-integral-20261113`.
- GitHub Actions no puede desplegar: el token de Cloudflare del repositorio está
  inactivo (diagnóstico confirmado por anotación de la ejecución 43420424959).
  El script ahora publica el mensaje seguro como anotación del check; no expone
  solicitudes, credenciales ni salida cruda de Wrangler.
- Se ha desplegado el backend mediante la conexión Cloudflare autorizada, en la
  cuenta y Worker existentes. Deployment ID `c958b157142d49eda066286d11f4953d`.
  Se preservaron todos los bindings, secretos y fecha/flags de compatibilidad.
  Lectura posterior de módulos confirma `validateOperations` desplegado.
- El workflow Pages comprueba después del despliegue el SHA de `version.json`,
  los dos módulos públicos nuevos y respuestas 401 sin sesión de estado,
  archivos y usuarios. No consulta ni modifica registros privados.
- Pendiente operativo ajeno a esta funcionalidad: renovar el token de Cloudflare
  en GitHub Actions para futuros despliegues automáticos del backend. La conexión
  Cloudflare de la sesión sigue siendo válida y permitió publicar este backend.
- La ejecución remota detectó una carrera con respuestas lentas: el mensaje de
  éxito anterior seguía visible durante otro guardado. Se retira al iniciar la
  escritura y el cuerpo del gestor queda inerte hasta recibir confirmación o error.
  La prueba de operaciones simula 150 ms adicionales en cada guardado para cubrirlo.

## Integración visual de gestión · 13 de noviembre de 2026

- Retirado el botón añadido junto al título del expediente. La pestaña Gestión
  monta el gestor dentro del expediente, sin abrir otra ventana modal.
- Pedidos, Cobros, Costes y Montaje se navegan por separado. Se conserva el
  apartado al guardar y al volver desde un formulario; los formularios incluyen
  «Volver a gestión». Las acciones principales y los campos comparten estilos.
- Inicio y Calendario presentan Agenda y avisos, con indicación de que pedidos y
  cobros se gestionan en cada expediente. El gestor independiente sigue disponible
  para agenda, avisos y borradores sin cobertura.
- Validación: 61 pruebas Node y batería completa de navegador; comprobaciones
  adicionales de navegación, cobro persistido dentro del expediente, desmontaje,
  reapertura y ausencia de desbordamiento en 390/768/1440 px. Capturas
  `test-results/gestion-integrada-*.png`. Chromium local: `/usr/bin/chromium`.
- Publicación solicitada por el usuario; se integra mediante PR y workflow Pages.

## Hoja imprimible de visita · 13 de noviembre de 2026

- Botón «Hoja de visita PDF» en la cabecera del expediente. PDF A4 local
  mediante jsPDF, datos guardados del trabajo y teléfono de la ficha de cliente
  como alternativa. Sin costes ni importes.
- Fecha/operario en blanco y cuadrícula vectorial de 5 mm, trazo gris de 0,1 mm,
  borde fino y al menos 120 mm de altura. Textos largos continúan en otras páginas.
- Ofrece abrir/imprimir, guardar y compartir cuando el dispositivo lo permite.
  Al cambiar de sección, volver a renderizar o cerrar se retira el PDF anterior.
- Nuevo módulo incluido en loader, caché PWA y artefacto Pages; no cambia backend.
- Comprobación inicial: 65 pruebas Node, formato, PDF de ejemplo y navegador con
  descarga real y revisión de acceso al botón a 390/768/1440 px.
- Publicación solicitada por el usuario. Se integra con las mejoras recientes
  de main, conservando hitos, precios por cliente y gestión integrada.

- A petición del usuario, la cuadrícula incluye el logo VS de
  `icons/icon-512.png` centrado, con opacidad del 6 %, detrás de las líneas.
  Se incorpora en el módulo para generar el PDF sin solicitudes de imágenes.

## Revisión de la hoja de visita · 13 de noviembre de 2026

- Cabecera con empresa y título separados, datos de contacto y cita antes del
  trabajo a realizar y observaciones opcionales. Se elimina la explicación del
  tamaño de cuadrícula.
- La marca de agua usa la misma silueta vectorial de `sketch.js`, en lugar del
  icono de instalación de la app. Se dibuja directamente en el PDF, sin petición
  de imagen ni dependencia de red.
- El acceso a la hoja tiene un bloque propio en el expediente y acciones de
  apertura y descarga, separado de editar y eliminar.
- Verificación: 68 pruebas unitarias y comprobación de navegador con descarga
  del PDF y acceso a 390, 768 y 1440 px.

## Acceso compacto a hoja de visita · 13 de noviembre de 2026

- A petición del usuario, el acceso es un icono de documento junto a «Editar
  trabajo», con nombre accesible y tooltip «Hoja de visita PDF».
- Se elimina el bloque introductorio separado; las acciones del PDF aparecen
  al pulsar el icono. Se actualiza la versión de caché PWA.
- Validación: 69 pruebas unitarias y comprobación de generación, descarga y
  acceso al PDF a 390, 768 y 1440 px en navegador.

## Hoja de visita sin separar los menús · 13 de noviembre de 2026

- Las opciones del PDF se abren en un diálogo superpuesto desde el icono,
  sin insertar un bloque entre la cabecera y las pestañas del expediente.
- Cierre con botón o Escape, conservando abierto el expediente y liberando
  la URL del PDF. Versión PWA actualizada.
- Verificación: 69 pruebas unitarias y navegador: generación y descarga,
  pestañas sin desplazamiento, cierre y Escape, y acceso a 390/768/1440 px.

## Nombre editable en fichas de clientes · 16 de noviembre de 2026

- Retirado `readonly` del nombre en la ficha de cliente, que impedía escribir
  y abrir el teclado móvil.
- El cambio de nombre guarda en una sola operación la ficha, los partes enlazados
  por nombre y los presupuestos vinculados, conservando el ID del cliente y los
  presupuestos de otros clientes homónimos.
- Actualizada la versión de caché PWA. Prueba de navegador con escritura,
  guardado, recarga y comprobación de enlaces; 78 pruebas Node superadas.

## Pulido manual o por tarifa y recargo antiguo a cero · 18 de noviembre de 2026

- Se parte de main `a7ec715`, conservando el recargo fijo en Ajustes y la tarifa
  inicial de 0,33 €/kg. Los presupuestos guardados conservan su tarifa: se muestra
  explícitamente y pueden recalcularse con «Aplicar tarifa actual de Ajustes».
  No se modifican automáticamente presupuestos guardados ni datos reales.
- Canto pulido permite elegir Manual (€/ml) o Por tarifa de vidrio, en editor
  normal y rápido. El manual no se sobrescribe al cambiar de vidrio; por tarifa
  muestra el precio del catálogo y avisa cuando falta. Ambos se guardan.
- Desglose de pulido en euros y fórmula del recargo por partida. El coste de
  vidrio y cantos excluye la energía, que tiene su propio importe.
- Caché PWA y versión actualizadas. Pruebas: 96 Node, navegador con datos
  ficticios y backend en memoria, comprobaciones 390/768/1024/1440 px,
  recargo guardado a cero, actualización explícita, modos de pulido,
  normal/rápido, doble y persistencia tras recargar.
- Publicación autorizada por el usuario mediante el workflow Pages existente.

## Paso 1 · Sistema de diseño · 1 de diciembre de 2026

- Variables de diseño reunidas al principio de `styles.css`. Los controles conservan la escala de lectura configurable. Los radios de 7 a 16 px pasan al valor más cercano de 8, 12 o 16 px. Se conservan los círculos y las píldoras.
- Pendiente tras este paso: accesibilidad, iconos, avisos, Inicio, esquema de color y módulos.

| Colores anteriores                                                                     | Variable                                                        |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `#15523e`, `#155b43`, `#116243`, `#155b40`, `#145942`                                  | `--vs-green`                                                    |
| `#e0e8e3`, `#e3e9e6`, `#e2e9e5`, `#dce7df`, `#dce7e0`, `#dce8df`, `#dbe8df`, `#dbe9df` | `--vs-border`                                                   |
| `#cbdcd1`, `#c7d9ce`, `#c7dace`, `#c5d8cc`, `#cadfd2`, `#c9dfd2`                       | `--vs-border-strong`                                            |
| `#d5dfd8`, `#d8dfdc`, `#dce5df`                                                        | `--vs-border-soft`                                              |
| `#f7faf8`, `#fafcfb`, `#f7f9f8`, `#f5f9f6`, `#f5f8f6`, `#f4f8f5`                       | `--vs-surface-subtle`                                           |
| `#eff8f3`, `#eff8f2`, `#f2f8f4`                                                        | `--vs-surface-accent`                                           |
| `#b42318`                                                                              | `--vs-error`                                                    |
| `#fff1f0`                                                                              | `--vs-error-surface`                                            |
| `#12844b`                                                                              | `--vs-success`                                                  |
| `#865515`                                                                              | `--vs-warning`                                                  |
| `#fff0d9`                                                                              | `--vs-warning-surface`                                          |
| `#285b9b`                                                                              | `--vs-info`                                                     |
| `#e5eeff`                                                                              | `--vs-info-surface`                                             |
| `#7651a0`                                                                              | `--vs-status-production`                                        |
| `#f1e7fc`                                                                              | `--vs-status-production-surface`                                |
| `#246849`                                                                              | `--vs-status-finished`                                          |
| `#e3f2e9`                                                                              | `--vs-status-finished-surface`                                  |
| `#a34657`                                                                              | `--vs-status-rejected`                                          |
| `#fbe6e9`                                                                              | `--vs-status-rejected-surface`                                  |
| `#475569`                                                                              | `--vs-status-archived`                                          |
| `#eceef0`                                                                              | `--vs-status-archived-surface`                                  |
| `white`, `#fff`                                                                        | `--vs-surface` para fondos y `--vs-on-accent` para texto blanco |

- Verificación: 113 pruebas unitarias, Prettier, revisión de secretos, `git diff --check` y prueba de navegador completa con datos ficticios.

## Paso 2 · Legibilidad y accesibilidad · 1 de diciembre de 2026

- Inter variable se sirve desde el mismo origen con licencia OFL. Tamaño mínimo de 12 px para el texto de interfaz, texto secundario más oscuro e indicador de foco también en enlaces, selectores y elementos plegables.
- Pendiente tras este paso: iconos, avisos, Inicio, esquema de color y módulos.

## Paso 3 · Iconos unificados · 1 de diciembre de 2026

- Los pictogramas de las acciones y tarjetas proceden de un conjunto SVG común en `index.html`. Los controles conservan su texto o nombre accesible y el saludo se muestra sin emoji.
- Pendiente tras este paso: avisos, Inicio, esquema de color y módulos.

## Paso 4 · Avisos y confirmaciones · 1 de diciembre de 2026

- Avisos temporales con texto seguro y anuncio accesible. Las confirmaciones de la interfaz esperan una respuesta explícita, permiten Escape y mantienen las condiciones anteriores. El nombre de la plantilla se introduce en el mismo componente.
- La carga de usuarios, fotografías y documentos muestra un estado visible. Se mantienen los diálogos de los flujos protegidos de copia y migración.
- Pendiente tras este paso: Inicio, esquema de color y módulos.

## Paso 5 · Inicio y acciones rápidas · 1 de diciembre de 2026

- Inicio destaca los trabajos de hoy, los avisos de material y montaje, los cobros pendientes y todos los presupuestos enviados que esperan respuesta. Cada bloque abre su lista o gestor. El seguimiento con fecha conserva sus propios criterios.
- El botón «Crear» de móvil abre parte, presupuesto, nota o medición desde cualquier sección. Cada acción usa su editor habitual y el presupuesto conserva la confirmación de descarte. Las insignias de trabajo tienen texto, color e icono.
- Pendiente tras este paso: esquema de color y módulos.

## Paso 6 · Esquema de color · 1 de diciembre de 2026

- Se aplica la alternativa de esquema claro completo y se retira la regla oscura parcial de hitos. La interfaz todavía combina colores propios de componentes con formularios, croquis y vistas de PDF. Activar una paleta oscura general sin resolverlos dejaría combinaciones mixtas sin contraste verificado. La preferencia oscura del dispositivo conserva el esquema claro en la aplicación.
- Pendiente tras este paso: modularización.

## Paso 7 · Módulos de interfaz · 1 de diciembre de 2026

- Inicio y Mediciones tienen módulos de presentación independientes. Presupuestos separa el listado y sus filtros de la composición de documentos y desgloses.
- Las vistas reutilizan `VSUtils.esc` como única implementación de escape HTML del frontend. El cargador, la caché PWA y el empaquetado registran los módulos.
- Pendiente tras este paso: comprobar la publicación conjunta de los siete pasos.

### Verificación de la entrega conjunta

- En cada paso se ejecutaron `npm test` (113 pruebas), `npx prettier --check .`, `npm run check:secrets`, `git diff --check` y la prueba de Chromium documentada arriba.
- La revisión final comprueba Inicio, Trabajos, Presupuestos, Clientes, Ajustes y Mediciones a 390, 768, 1024 y 1440 px. Se ajustaron la cabecera de Clientes y los controles principales para evitar desbordamiento y alcanzar 44 px de altura.
- El texto atenuado con `#55675c` tiene contraste de 5,56:1 sobre `#f4f6f5` y de 6,03:1 sobre blanco. La prueba de navegador confirma la carga de Inter desde el mismo origen.
- La rama final acumula los siete pasos sobre `main` en `f6a6067`. Las verificaciones de negocio usan exclusivamente datos ficticios y los servicios simulados del proyecto.
