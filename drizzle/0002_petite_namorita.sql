CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"cpf_encrypted" text,
	"cpf_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clients_cpf_hash_unique" UNIQUE("cpf_hash"),
	CONSTRAINT "clients_phone_digits" CHECK ("clients"."phone" ~ '^[0-9]{10,11}$'),
	CONSTRAINT "clients_cpf_pair" CHECK (("clients"."cpf_encrypted" is null) = ("clients"."cpf_hash" is null)),
	CONSTRAINT "clients_cpf_hash_hex" CHECK ("clients"."cpf_hash" is null or "clients"."cpf_hash" ~ '^[0-9a-f]{64}$')
);
