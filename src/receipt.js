import { formatUnits, getAddress, isHash } from 'viem';
import { networks } from './networks.js';

export function receiptAmount(units) {
  const [whole, fraction = ''] = formatUnits(units, 6).split('.');
  return BigInt(whole).toLocaleString('en-US') + '.' + fraction.padEnd(2, '0');
}

const types = {
  Funded: { title: 'Escrow funding', status: 'In escrow', route: 'Client → Escrow' },
  Paid: { title: 'Payment', status: 'Paid', route: 'Escrow → Freelancer' },
  Refunded: { title: 'Refund', status: 'Refunded', route: 'Escrow → Client' },
};

export async function prepareReceipt({ network, project, item, contract, id, index, records, usdc }, arc) {
  const { arcLabel, arcId, arcExplorer } = networks[network];
  const expected = [['Funded', item.fundedBlock, records.fund]];
  if (item.settledBlock) expected.push([item.status === 4 ? 'Paid' : 'Refunded', item.settledBlock, records.settled]);

  const transfers = await Promise.all(expected.map(async ([name, number, event]) => {
    if (!event || event.removed || event.eventName !== name || event.blockNumber !== number ||
        !isHash(event.transactionHash) || !isHash(event.blockHash) || getAddress(event.address) !== getAddress(contract) ||
        event.args.projectId !== id || event.args.milestoneId !== BigInt(index) || event.args.amount !== item.amount) {
      throw new Error('The payment records are incomplete. Refresh the milestone and try again.');
    }
    const block = await arc.getBlock({ blockHash: event.blockHash });
    if (block.number !== number || block.hash !== event.blockHash) throw new Error('Could not confirm the payment block.');
    const date = new Date(Number(block.timestamp) * 1000);
    const day = date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
    return {
      ...types[name], name, block: number.toString(), hash: event.transactionHash,
      date: day + ' · ' + date.toISOString().slice(11, 19) + ' UTC',
      url: arcExplorer + '/tx/' + event.transactionHash,
    };
  }));
  const last = transfers.at(-1);
  return {
    network, arcLabel, arcId, explorer: new URL(arcExplorer).hostname,
    project: project.title, milestone: item.title, projectId: String(id), milestoneNumber: index + 1,
    client: getAddress(project.client), freelancer: getAddress(project.freelancer),
    escrow: getAddress(contract), token: getAddress(usdc), amount: receiptAmount(item.amount),
    transfers, last, reference: last.hash.slice(2, 14).toUpperCase(),
    filename: `milestone-${network}-${id}-${index + 1}-${last.name.toLowerCase()}.png`,
  };
}
