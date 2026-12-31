// O Next ignora .env.local em NODE_ENV=test; carrega direto (não sobrescreve variáveis já definidas).
process.loadEnvFile(".env.local");
