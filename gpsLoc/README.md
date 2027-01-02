# gpsLoc

Aplicación estática para gestionar localizaciones personales. Se sirve desde `/gpsLoc/` junto con las demás webs del repositorio. Para probarla en local, sirve el repositorio por HTTP y abre `http://localhost:8000/gpsLoc/`.

## Supabase

### Aplicar las migraciones

El [proyecto compartido de Webs](https://supabase.com/dashboard/project/nxuqkvuvmllqihaefjky) tiene activado el despliegue a producción desde `main`. Al recibir un push a esa rama, la integración de GitHub aplica las versiones pendientes de `supabase/migrations/` en orden y registra cada una en `supabase_migrations.schema_migrations`. El resultado aparece en el check **Supabase Preview** del commit. [Integración de GitHub en Supabase](https://supabase.com/docs/guides/deployment/branching/github-integration#deploying-changes-to-production)

1. Guarda cada cambio de esquema en un archivo nuevo con el formato `supabase/migrations/<fecha UTC YYYYMMDDHHMMSS>_<nombre>.sql`. Conserva las versiones ya aplicadas.
2. Prueba la migración en una base local o de pruebas y súbela al repositorio para que llegue a `main`. La [migración inicial de gpsLoc](../supabase/migrations/20261211120000_gps_loc.sql) crea las tablas y políticas. La [migración de acceso administrativo](../supabase/migrations/20261217130000_admin_personal_app_access.sql) requiere también que exista la tabla de autorizaciones de FinTin.
3. Comprueba que **Supabase Preview** termina correctamente. Reserva el SQL Editor de producción para consultas de diagnóstico y operaciones de datos autorizadas. Ejecutar allí el contenido de una migración deja su versión fuera del historial automático.

### Si Supabase indica que la tabla ya existe

Un error `42P07` al crear `gps_usuarios_autorizados` puede indicar que el SQL se ejecutó manualmente y que su versión falta en el historial. Usa estos comandos desde la raíz de Webs para consultar el historial del proyecto correcto.

```sh
supabase login
supabase link --project-ref nxuqkvuvmllqihaefjky
supabase migration list --linked
```

Antes de reparar el historial, compara el esquema remoto con **toda** la migración afectada, incluidas las tablas, restricciones, índices, funciones, políticas y permisos que defina. Si la versión falta y todos los cambios ya existen, puedes registrarla como aplicada. El ejemplo siguiente corresponde a la migración inicial de gpsLoc.

```sh
supabase migration repair 20261211120000 --status applied --linked
supabase migration list --linked
```

`migration repair` actualiza el historial sin ejecutar el SQL de la migración ni cambiar las filas de gpsLoc. Si detectas diferencias o una aplicación parcial, revisa y reconcilia el esquema conservando las tablas y sus datos antes de registrar la versión. Tras la reparación, comprueba **Supabase Preview** en un nuevo push a `main`. [Guía de reparación del historial de Supabase](https://supabase.com/docs/guides/deployment/database-migrations#step-3-if-the-migration-history-table-is-wrong)

### Autorizar una cuenta

Para autorizar una cuenta existente de Supabase Auth, usa su UUID de Authentication → Users.

```sql
insert into public.gps_usuarios_autorizados (user_id)
values ('UUID-DE-AUTHENTICATION')
on conflict (user_id) do update set activo = true;
```

El acceso sigue el modelo de FinTin, con correo electrónico o alias de Games y contraseña de Supabase Auth, sesión local de 7 días y autorización explícita por aplicación. Cada usuario puede consultar y modificar sus propias categorías y localizaciones. Para eliminar una categoría con localizaciones, primero reasígnalas a otra.

## Mapas e instalación

Google Maps usa primero el enlace guardado, luego las coordenadas y por último la dirección. Waze usa las coordenadas o, si faltan, la dirección. El visor de gpsLoc se abre en la misma pestaña y muestra OpenStreetMap. El mapa general muestra las localizaciones que se pueden situar. El filtro de la franja superior permite ver una categoría concreta o todas. Cada categoría tiene su propio color. Con «Todas» se muestra una leyenda con el nombre y el color de cada categoría. Los puntos compartidos muestran los colores de las categorías presentes. En el mapa general y en el individual, pulsa el marcador para abrir sus enlaces a Google Maps y Waze, editar la localización o copiar sus coordenadas. También puedes copiarlas desde el botón de cada fila de la tabla. Si solo hay una dirección, gpsLoc intenta encontrar sus coordenadas al pulsar el botón. En escritorio, pulsa una fila o activa el nombre con el teclado para consultar los datos guardados en modo lectura. Cada campo con contenido tiene su botón de copia y puedes abrir el formulario con «Editar». Desde el móvil, toca una fila o sus tres puntos para abrir sus acciones. Al pegar coordenadas, gpsLoc busca su dirección. Si escribes las coordenadas a mano, la búsqueda empieza al salir del campo o al guardar la nueva localización. Se respeta la dirección introducida a mano. Las localizaciones que solo tengan dirección se añaden conforme Photon encuentre cada punto. El buscador permite introducir coordenadas o una dirección. «Mi ubicación» centra el mapa en tu posición y la señala en azul. El navegador puede pedir permiso de ubicación al pulsar el botón. Con «Añadir localización» puedes elegir un punto del mapa y guardar sus coordenadas y la dirección que encuentre [Photon](https://github.com/komoot/photon). Si el servicio de direcciones no responde, puedes completar ese campo a mano. Al pegar un enlace de Google Maps, gpsLoc intenta rellenar el campo de coordenadas si está vacío. Admite enlaces cortos y enlaces de lugar o búsqueda que incluyan coordenadas reconocibles. Una vez obtenido el punto, busca también la dirección si falta. El enlace original se conserva. Si el enlace corto incluye una dirección en el texto de búsqueda, gpsLoc puede copiarla en el formulario aunque falten las coordenadas. El texto puede incluir el nombre del lugar. Cuando el enlace solo devuelve la dirección, gpsLoc busca un punto aproximado con Photon. Pulsa «Revisar punto en el mapa», ajusta la cruz si hace falta y confirma el punto antes de guardar. Puedes omitirlo para conservar solo la dirección o introducir las coordenadas a mano.

El autocompletado usa la función `gps-resolve-maps` del proyecto compartido de Supabase. Para habilitarlo, despliega la función desde la raíz de Webs con `supabase functions deploy gps-resolve-maps --project-ref nxuqkvuvmllqihaefjky`. La función comprueba el permiso de gpsLoc de la sesión antes de consultar el enlace. Si ya estaba desplegada, actualiza ambos archivos de la función en Supabase para habilitar la lectura de la dirección.

En iPhone y iPad compatibles, «Abrir en la app de mapas predeterminada» envía el punto o la dirección al sistema. Android también ofrece la apertura en una app de mapas. Los marcadores ofrecen Apple Maps cuando no hay un enlace a la app predeterminada. En iPhone y iPad, la app que lo recibe depende de la versión de iOS, la región y la opción seleccionada en Ajustes → Apps → Apps por omisión → Navegación. Consulta la [guía de Apple sobre apps predeterminadas](https://support.apple.com/es-es/121430).

Cuando un favorito tiene una dirección guardada, la fila, el menú de tres puntos del móvil y el marcador ofrecen «Copiar dirección» además de «Copiar coordenadas». Para usar el destino en la app gratuita de TomTom, copia la dirección o las coordenadas, pégalas en «Buscar» y comprueba el punto antes de iniciar la ruta.

La instalación requiere HTTPS o localhost. En iOS, abre la web en Safari y usa Compartir → Añadir a pantalla de inicio. El service worker almacena los archivos estáticos de gpsLoc. El acceso a Supabase y los mapas requieren conexión.
