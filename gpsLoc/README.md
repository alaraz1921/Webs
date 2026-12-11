# gpsLoc

Aplicación estática para gestionar localizaciones personales. Se sirve desde `/gpsLoc/` junto con las demás webs del repositorio. Para probarla en local, sirve el repositorio por HTTP y abre `http://localhost:8000/gpsLoc/`.

## Supabase

En el [SQL Editor del proyecto compartido](https://supabase.com/dashboard/project/nxuqkvuvmllqihaefjky/sql), ejecuta [la migración de gpsLoc](../supabase/migrations/20261211120000_gps_loc.sql) una vez. Para autorizar una cuenta existente de Supabase Auth, usa su UUID de Authentication → Users.

```sql
insert into public.gps_usuarios_autorizados (user_id)
values ('UUID-DE-AUTHENTICATION')
on conflict (user_id) do update set activo = true;
```

El acceso sigue el modelo de FinTin, con correo y contraseña de Supabase Auth, sesión local de 12 horas y autorización explícita por aplicación. Cada usuario puede consultar y modificar sus propias categorías y localizaciones. Para eliminar una categoría con localizaciones, primero reasígnalas a otra.

## Mapas e instalación

Google Maps usa primero el enlace guardado, luego las coordenadas y por último la dirección. Waze usa las coordenadas o, si faltan, la dirección. El visor de gpsLoc se abre en la misma pestaña y muestra OpenStreetMap. El mapa general muestra las localizaciones que se pueden situar. El filtro de la franja superior permite ver una categoría concreta o todas. Cada categoría tiene su propio color. Con «Todas» se muestra una leyenda con el nombre y el color de cada categoría. Los puntos compartidos muestran los colores de las categorías presentes. En el mapa general y en el individual, pulsa el marcador para abrir sus enlaces a Google Maps y Waze, editar la localización o copiar sus coordenadas. También puedes copiarlas desde el botón de cada fila de la tabla. Si solo hay una dirección, gpsLoc intenta encontrar sus coordenadas al pulsar el botón. Desde el móvil, pulsa los tres puntos de una fila para abrir sus acciones. Al pegar coordenadas o un enlace de Google Maps en el formulario, gpsLoc intenta completar las coordenadas y la dirección que pueda obtener. Las localizaciones que solo tengan dirección se añaden conforme Photon encuentre cada punto. El buscador permite introducir coordenadas o una dirección. «Mi ubicación» centra el mapa en tu posición y la señala en azul. El navegador puede pedir permiso de ubicación al pulsar el botón. Con «Añadir localización» puedes elegir un punto del mapa y guardar sus coordenadas y la dirección que encuentre [Photon](https://github.com/komoot/photon). Si el servicio de direcciones no responde, puedes completar ese campo a mano. Los enlaces cortos se expanden con la función de Supabase `gps-resolve-maps`. Para activarla en el proyecto compartido, ejecuta desde la raíz de Webs, con una sesión de administrador de Supabase CLI:

```sh
supabase functions deploy gps-resolve-maps --project-ref nxuqkvuvmllqihaefjky
```

La función requiere una cuenta autorizada para gpsLoc. Los enlaces largos se analizan en la web.

La instalación requiere HTTPS o localhost. En iOS, abre la web en Safari y usa Compartir → Añadir a pantalla de inicio. El service worker almacena los archivos estáticos de gpsLoc. El acceso a Supabase y los mapas requieren conexión.
