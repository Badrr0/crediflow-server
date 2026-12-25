\# CrediFlow API Documentation



\## Base URL

http://localhost:5000



\## Authentication



Ø§Ù„Ù†Ø¸Ø§Ù… ÙŠØ³ØªØ®Ø¯Ù… \*\*JWT (JSON Web Token)\*\*.



\- Ø¨Ø¹Ø¯ ØªØ³Ø¬ÙŠÙ„ Ø§Ù„Ø¯Ø®ÙˆÙ„ Ø£Ùˆ Ø¥Ù†Ø´Ø§Ø¡ Ø§Ù„Ø­Ø³Ø§Ø¨ØŒ ØªØ­ØµÙ„ Ø¹Ù„Ù‰ `token`

\- Ø£Ø±Ø³Ù„ Ø§Ù„ØªÙˆÙƒÙ† ÙÙŠ ÙƒÙ„ Ø·Ù„Ø¨ Ù…Ø­Ù…ÙŠ Ø¹Ø¨Ø± Ø§Ù„Ù€ header:



\- Ù…Ø¯Ø© ØµÙ„Ø§Ø­ÙŠØ© Ø§Ù„ØªÙˆÙƒÙ†: \*\*7 Ø£ÙŠØ§Ù…\*\* (604800 Ø«Ø§Ù†ÙŠØ©)

\- Ø§Ù„ØªÙˆÙƒÙ† ÙŠØ­ØªÙˆÙŠ Ø¹Ù„Ù‰: `userId`, `workspaceId`, `iat`, `exp`



\---



\## Endpoints



\### 1. Health Check



\*\*`GET /`\*\*



ÙØ­Øµ Ø³Ø±ÙŠØ¹ Ø£Ù† Ø§Ù„Ø®Ø§Ø¯Ù… ÙŠØ¹Ù…Ù„.



\*\*Request:\*\*

```powershell

Invoke-RestMethod -Uri "http://localhost:5000/" -Method GET
{

\&#x20; "name": "CrediFlow API",

\&#x20; "message": "API is running successfully!",

\&#x20; "status": "success"

}
