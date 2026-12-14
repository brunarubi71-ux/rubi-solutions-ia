# Banco de dados da Cantina (Supabase)

- Projeto: `cantina-vila-anchieta` (região São Paulo, sa-east-1)
- `migrations/` guarda a estrutura do banco (tabelas, regras de acesso e funções), para recriar o banco se preciso.
- `functions/admin/` é a função que cria contas de Adm e troca as senhas do caixa e do balcão.

Perfis: `admin` (cada Adm tem usuário e senha), `caixa` e `balcao` (uma senha de 6 números compartilhada por cada lugar).
