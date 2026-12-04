# PetClinic Dashboard

Interfaz web para los flujos principales de Spring PetClinic REST: propietarios, mascotas, visitas, veterinarios y catálogos.

## Desarrollo local

Requiere Node.js 20.19+ o 22.12+ y npm. Inicia Spring PetClinic REST en el puerto `9966`, luego ejecuta desde esta carpeta:

```powershell
npm install
npm run dev
```

Abre `http://127.0.0.1:4173`. Vite reenvía las llamadas `/api/*` al backend local (`http://127.0.0.1:9966/petclinic/api`), así que no hace falta configurar CORS para desarrollo.

## Preparar el despliegue en Vercel

Este repositorio despliega solo el frontend. La API Java debe estar publicada aparte en una URL HTTPS accesible desde el navegador y configurada para aceptar solicitudes del dominio de Vercel.

1. Importa este repositorio en Vercel.
2. Usa el preset **Vite**, Build Command `npm run build` y Output Directory `dist` (también declarados en `vercel.json`).
3. En Environment Variables, configura `VITE_API_BASE_URL` con la URL pública de la API, incluido su contexto y prefijo, por ejemplo `https://api.tudominio.com/petclinic/api`.
4. Permite en CORS del backend el dominio de producción de Vercel y los dominios Preview que vayas a usar.
5. Vuelve a desplegar después de guardar la variable.

No configures `localhost` en Vercel: desde el navegador de cada visitante apuntaría a su propio equipo. La variable `VITE_API_BASE_URL` se incluye en el JavaScript público durante el build; úsala solo para una URL base pública, nunca para contraseñas o tokens.

## Alcance de la interfaz

- Propietarios: listado, búsqueda, ficha, alta, edición y eliminación.
- Mascotas: consulta, alta, edición y eliminación desde la ficha del propietario.
- Visitas: historial, detalle, alta, edición y eliminación.
- Veterinarios, tipos de mascota y especialidades: consulta de directorios y catálogos.
- El indicador de conexión y los mensajes muestran las respuestas HTTP que entrega la API.

El JAR de desarrollo de este proyecto usa H2 local; no es una base de datos de producción persistente.
