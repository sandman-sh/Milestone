import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import solc from 'solc';

const require = createRequire(import.meta.url);
const name = 'contracts/MilestoneEscrow.sol';
const input = {
  language: 'Solidity',
  sources: { [name]: { content: readFileSync(new URL('../' + name, import.meta.url), 'utf8') } },
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'cancun',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
  },
};
const output = JSON.parse(solc.compile(JSON.stringify(input), { import: (path) => {
  try { return { contents: readFileSync(require.resolve(path), 'utf8') }; }
  catch { return { error: `Missing Solidity import ${path}` }; }
} }));
for (const item of output.errors ?? []) console.error(item.formattedMessage);
if (output.errors?.some((item) => item.severity === 'error')) process.exit(1);
const { abi, evm } = output.contracts[name].MilestoneEscrow;
writeFileSync(new URL('../src/escrow.generated.json', import.meta.url), JSON.stringify({
  abi, bytecode: `0x${evm.bytecode.object}`, runtime: `0x${evm.deployedBytecode.object}`,
}));
