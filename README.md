# Aleja Uñas

PWA (Android e iOS) para reservas y administración de un spa de uñas. React + TypeScript + Supabase.

- `/` página pública de reservas
- `/admin` panel: inicio, agenda, clientes, servicios, finanzas, reportes y ajustes

Es una sola app: al ingresar (o al abrirla) con una cuenta de administración se abre el panel. El permiso lo valida la base de datos.

## Puesta en marcha

1. **Base de datos.** En un proyecto Supabase nuevo, ejecuta `supabase/migrations/0001_aleja.sql`.
2. **Administrador.** En Supabase: Authentication > Users > Add user (correo y contraseña, marcando "Auto Confirm User").
   Luego, en SQL Editor:
   ```sql
   insert into public.admins select id from auth.users where email = 'CORREO_DEL_ADMIN';
   ```
3. **Cerrar registros.** En Authentication, desactiva que usuarios nuevos se registren.
4. **Variables.** Copia `.env.example` como `.env` con la URL y la clave *publishable* del proyecto. Nunca uses la clave secreta.
5. **Ejecutar.** `npm install` y `npm run dev`.
6. **Publicar (Cloudflare Workers).** En Cloudflare: Workers & Pages > Create > importar este repositorio. Build command `npm run build`, deploy command `npx wrangler deploy`, y en Build variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_KEY`.
7. **Recuperar contraseña.** En Authentication > URL Configuration, pon la dirección publicada como Site URL y agrega `https://TU-DOMINIO/admin` en Redirect URLs.

## Logo
`npm run icons -- ruta/al/logo.png` genera los íconos de la app.

## Instalar en el celular
- Android (Chrome): botón "Instalar".
- iPhone (Safari): Compartir > Agregar a inicio.

## Cómo funciona
- Una sola agenda: no permite dos citas al mismo tiempo. Para varias manicuristas a la vez habría que ampliarla.
- Solo cuenta como ingreso el pago registrado y no anulado.
- Horario inicial: lunes a sábado, 9:00 a 19:00, descanso 13:00 a 14:00. Se cambia en Ajustes, igual que precios y duraciones en Servicios.
- WhatsApp: botones con el mensaje ya escrito. El envío automático (`supabase/functions/whatsapp-recordatorios`) es opcional, necesita una cuenta de WhatsApp Business de Meta y no se ha probado.
- Los avisos aparecen mientras el panel está abierto. No hay notificaciones push con la app cerrada.
