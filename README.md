# Os Mais EAPC 2026 • Site de Votação (Firebase RTDB)

Site de votação temática nas cores **roxo, rosa e dourado** para os 39 alunos e 56 categorias da turma, com trava de **1 voto por dispositivo** integrada ao **Firebase Realtime Database (RTDB)** (`os-mais-eapc`) e apuração **restrita ao administrador**.

## Como funciona

- **1 voto por dispositivo:** cada aparelho recebe um `deviceId` persistido em três camadas (`localStorage`, `IndexedDB` e `Cookie`) e gravado em `/ballots/{deviceId}` no RTDB. Assim, toda a turma consegue votar normalmente mesmo usando o **mesmo Wi-Fi da escola**, mas cada aparelho vota apenas 1 vez.
- **Apuração escondida no topo:** há um ícone discreto `⚙` no canto superior direito da tela. Ao clicar, o site pede a senha de administrador configurada via hash SHA-256 em `firebase-config.js`, e só começa a ler todos os votos do RTDB depois do login.

## Passo final no Firebase Console (Regras do RTDB)

1. No **Firebase Console** do projeto `os-mais-eapc`, abra **Realtime Database → Regras (Rules)**.
2. Cole o conteúdo de `database.rules.json` e clique em **Publicar**:
   - `".write": "!data.exists()"` garante no servidor que cada `deviceId` só consiga gravar **uma única vez**.
3. Confira se a URL exibida no topo do seu **Realtime Database** é exatamente `https://os-mais-eapc-default-rtdb.firebaseio.com`; se for de outra região, atualize `databaseURL` em `firebase-config.js`.
