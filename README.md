# Document RAG — App

Interfaz de un sistema RAG sobre documentos propios: subida con estado de
ingesta en vivo, chat con **citas verificables** e inspección de la
recuperación.

- API: [DocumentRAG-api](https://github.com/brunobulacia/DocumentRAG-api)

## Pantallas

| Ruta | Qué hace |
| --- | --- |
| `/login` | Autenticación con JWT y refresh automático. |
| `/documents` | Subida múltiple y estado de ingesta en tiempo real por SSE. Los rechazos se listan aparte de los errores del sistema. |
| `/chat` | Chat con streaming token a token, etapas del grafo, citas con su fragmento y página, regenerar, detener y exportar. |
| `/search` | Inspecciona la recuperación sin pasar por el LLM: muestra el rango vectorial y léxico de cada resultado. |

## Puesta en marcha

Requisitos: Node 22 y la API corriendo (ver
[DocumentRAG-api](https://github.com/brunobulacia/DocumentRAG-api)).

```bash
cp .env.example .env.local   # BACKEND_URL apunta a la API
npm install
npm run dev
```

Queda en http://localhost:3000. Las credenciales de desarrollo las imprime el
`seed` de la API.

## Stack

Next.js (App Router) · TypeScript · Tailwind CSS · TanStack Query

## Decisiones

**Todo pasa por `/api/*`, que Next reescribe al backend.** Mismo origen: sin
CORS y sin exponer la URL interna de la API al navegador.

**No se usa `EventSource` para el streaming.** Solo admite GET y no deja mandar
la cabecera de autenticación. Con `fetch` + `ReadableStream` se controlan ambas
cosas.

**El refresh del token se serializa en una sola promesa compartida.** El refresh
rota el token en el servidor, así que dos renovaciones en paralelo harían que la
segunda invalide a la primera y cierre la sesión.

**La pregunta se muestra apenas se envía.** Solo se persiste al terminar el
turno; sin ese eco el usuario ve su texto desaparecer durante la generación.

**La abstención se marca en la interfaz.** Que el sistema diga "no sé" es una
respuesta correcta, y el usuario debe poder distinguirla de una respuesta
fundamentada.

**Al terminar el turno se recargan los mensajes en vez de construirlos en el
cliente.** La vista es siempre lo que hay en la base.

## Nota sobre el streaming

La API manda `Cache-Control: no-transform` en los endpoints SSE. Sin eso, el
proxy de Next comprime la respuesta con gzip y gzip la acumula hasta el final:
el navegador recibiría todos los eventos de golpe al terminar. Medido en
Chromium: 15029 ms → 20 ms hasta el primer evento.
