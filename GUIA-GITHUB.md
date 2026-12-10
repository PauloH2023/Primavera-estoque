# Como colocar o Primavera Estoque no GitHub

Guia passo a passo, sem precisar saber programar.
Este projeto foi criado no **Lovable**, assim como o Primavera Entregas. Por isso existem dois caminhos.
Use o **Caminho A**, que é o mesmo padrão do Entregas e mantém Lovable e GitHub sincronizados.

---

## Antes de começar

1. Crie uma conta grátis em https://github.com (se ainda não tiver).
   Dica: use o mesmo e-mail da conta do Lovable.
2. Descompacte o arquivo `primavera-estoque-v2.zip` numa pasta do seu PC.

---

## Caminho A (recomendado): ligar o Lovable ao GitHub

O Lovable cria o repositório sozinho e, a partir daí, **tudo o que for alterado de um lado aparece do outro**.

1. Abra o projeto **PRIMAVERA Estoque** no Lovable.
2. No canto superior direito, clique no ícone do **GitHub** → **Connect to GitHub**.
3. Autorize o Lovable na sua conta do GitHub (clique em *Authorize*).
4. Escolha sua conta e clique em **Create repository**.
   Sugestão de nome: `primavera-estoque` (o Entregas pode ficar como `primavera-entregas`).
5. Pronto: o repositório já existe em `https://github.com/SEU-USUARIO/primavera-estoque`.

### Enviar os arquivos novos (esta versão) para o repositório

Opção 1, pelo site (mais simples):

1. Abra o repositório no GitHub.
2. Clique em **Add file** → **Upload files**.
3. Arraste **o conteúdo** da pasta descompactada (as pastas `src`, `public` e os arquivos soltos como
   `package.json`, `AGENTS.md`, `GUIA-GITHUB.md`). Não arraste a pasta de fora, só o que está dentro dela.
4. Em *Commit changes*, escreva: `Módulos operacionais, API Chronos e padrão visual Primavera`.
5. Clique em **Commit changes**.
6. Volte ao Lovable: em alguns segundos as telas novas aparecem lá.

Opção 2, com o **GitHub Desktop** (melhor para atualizar sempre):

1. Baixe em https://desktop.github.com e entre com sua conta.
2. **File → Clone repository** → escolha `primavera-estoque` → **Clone**.
3. Copie os arquivos da pasta descompactada para dentro da pasta clonada, substituindo os antigos.
4. No GitHub Desktop aparecem os arquivos alterados. Escreva o resumo embaixo, à esquerda,
   e clique em **Commit to main**.
5. Clique em **Push origin** (botão azul no topo).

> ⚠️ Não use "force push" nem apague o histórico: o Lovable depende dele.

---

## Caminho B: repositório novo, sem o Lovable

Use só se não quiser mais editar pelo Lovable.

1. No GitHub, clique no **+** (canto superior direito) → **New repository**.
2. Nome: `primavera-estoque`. Marque **Private** (privado).
   Não marque "Add a README" (o projeto já tem um).
3. Clique em **Create repository**.
4. Na página que abrir, clique em **uploading an existing file** e siga os passos 3 a 5 da Opção 1 acima.

---

## Rodar o projeto no seu PC (opcional)

1. Instale o **Node.js** (versão LTS) em https://nodejs.org.
2. Abra a pasta do projeto, clique na barra de endereço do Explorer, digite `cmd` e tecle Enter.
3. Digite, um comando por vez:

```
npm install
npm run dev
```

4. Abra no navegador o endereço que aparecer (normalmente http://localhost:3000 ou :5173).

Outros comandos úteis:

| Comando | Para que serve |
|---|---|
| `npm test` | roda os testes automáticos |
| `npm run build` | gera a versão final para publicar |

---

## Padrão "Produtos Primavera" (para os dois apps)

| Item | Primavera Entregas | Primavera Estoque |
|---|---|---|
| Ferramenta | Lovable + GitHub | Lovable + GitHub |
| Tecnologia | React + TypeScript + Tailwind | React + TypeScript + Tailwind |
| Cores | vinho, creme, vermelho, âmbar | iguais |
| Fontes | Space Grotesk + Inter | iguais |
| Menu | lateral vinho, por seções, Ctrl+K | igual |
| Chronos | só leitura (planilha) | só leitura (PDF, Excel ou API) |

Sugestão: no GitHub, crie uma **Organization** grátis chamada `produtos-primavera` e coloque os dois
repositórios lá (Settings do repositório → **Transfer ownership**). Assim fica tudo num lugar só.
