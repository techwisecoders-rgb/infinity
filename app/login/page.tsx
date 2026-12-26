import LoginClient from "./login-client";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}


function firstParam(val: string | string[] | undefined): string | null {
  if (typeof val === "string") return val;
  if (Array.isArray(val) && typeof val[0] === "string") return val[0];
  return null;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const initialType = firstParam(params.type);
  const initialRegister = firstParam(params.register) === "true";
  const initialNext = firstParam(params.next);

  return (
    <LoginClient
      initialType={initialType}
      initialRegister={initialRegister}
      initialNext={initialNext}
    />
  );
}
