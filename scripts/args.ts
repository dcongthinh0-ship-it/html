export function getArg(name: string, fallback = "") {
  const flag = `--${name}`;
  const index = process.argv.indexOf(flag);
  if (index >= 0) return process.argv[index + 1] ?? fallback;
  const inline = process.argv.find((arg) => arg.startsWith(`${flag}=`));
  return inline?.slice(flag.length + 1) ?? fallback;
}

export function hasArg(name: string) {
  return process.argv.includes(`--${name}`);
}
