import * as ExcelJS from 'exceljs';
import * as fs from 'fs';
import * as PDFKitNs from 'pdfkit';

const PDFDocumentCtor = (
  (PDFKitNs as unknown as { default?: typeof PDFKitNs }).default ?? PDFKitNs
) as unknown as typeof PDFKitNs;

export interface ExportReportPayload {
  vaultName: string;
  vaultId: string;
  stellarVaultPublicKey: string;
  sorobanContractId: string;
  backingType: string;
  generatedAt: Date;
  months: number;
  overview: {
    totalContributedVnd: string;
    totalSpentVnd: string;
    currentBalanceVnd: string;
    lockedPendingVnd: string;
    availableVnd: string;
    contributionCount: number;
    spendCount: number;
  };
  memberContributions: Array<{
    fullName: string;
    totalVnd: string;
    count: number;
    sharePct: number;
  }>;
  subFundBreakdown: Array<{
    name: string;
    category: string;
    balanceVnd: string;
    lockedPendingVnd: string;
    spentVnd: string;
    defaultAllocationPct: number;
  }>;
  monthlyTrend: Array<{
    month: string;
    contributedVnd: string;
    spentVnd: string;
    netVnd: string;
  }>;
  transactions: Array<{
    occurredAt: Date;
    title: string;
    txType: string;
    direction: string;
    amountVnd: string;
    status: string;
    actorName: string;
    subFundName: string | null;
    txHash: string | null;
    ledgerSequence: string | null;
    explorerUrl: string | null;
  }>;
}

function formatVnd(vndStr: string): string {
  const n = BigInt(vndStr || '0');
  const sign = n < 0n ? '-' : '';
  const digits = (n < 0n ? -n : n).toString();
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${formatted} VND`;
}

function resolveUnicodeFontPath(): string | null {
  const candidates = [
    'C:\\Windows\\Fonts\\arial.ttf',
    'C:\\Windows\\Fonts\\segoeui.ttf',
    'C:\\Windows\\Fonts\\tahoma.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      // Ignore permission errors
    }
  }
  return null;
}

/**
 * Generates a real PDF report (with Vietnamese Unicode font when available + Stellar tx hashes).
 */
export async function buildFinancialReportPdf(data: ExportReportPayload): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocumentCtor({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const fontPath = resolveUnicodeFontPath();
    if (fontPath) {
      doc.registerFont('BodyFont', fontPath);
      doc.font('BodyFont');
    }

    doc.fontSize(18).fillColor('#2F6690').text('FAMILYVAULT - BAO CAO TAI CHINH GIA DINH');
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor('#655C54')
      .text(`Quy gia dinh: ${data.vaultName} (${data.vaultId})`)
      .text(`Soroban Contract: ${data.sorobanContractId} | Loai: ${data.backingType}`)
      .text(`Vi Stellar Vault: ${data.stellarVaultPublicKey}`)
      .text(`Thoi gian xuat: ${data.generatedAt.toISOString()} (Ky thong ke: ${data.months} thang)`);

    doc.moveDown(0.8);
    doc.fontSize(13).fillColor('#25201C').text('1. Tong quan Dong tien');
    doc.fontSize(10).fillColor('#25201C');
    doc.text(`• Tong da dong gop (${data.overview.contributionCount} luot): ${formatVnd(data.overview.totalContributedVnd)}`);
    doc.text(`• Tong da chi tieu (${data.overview.spendCount} khoan): ${formatVnd(data.overview.totalSpentVnd)}`);
    doc.text(`• So du hien tai: ${formatVnd(data.overview.currentBalanceVnd)}`);
    doc.text(`• So du kha dung: ${formatVnd(data.overview.availableVnd)}`);
    doc.text(`• Dang giu cho cho duyet: ${formatVnd(data.overview.lockedPendingVnd)}`);

    doc.moveDown(0.8);
    doc.fontSize(13).text('2. Dong gop theo Thanh vien');
    doc.fontSize(10);
    if (data.memberContributions.length === 0) {
      doc.text('Chua co dong gop da xac nhan.');
    } else {
      for (const m of data.memberContributions) {
        doc.text(`• ${m.fullName}: ${formatVnd(m.totalVnd)} (${m.sharePct}% - ${m.count} giao dich)`);
      }
    }

    doc.moveDown(0.8);
    doc.fontSize(13).text('3. Chi tiet 5 Quy Thanh phan');
    doc.fontSize(10);
    for (const sf of data.subFundBreakdown) {
      doc.text(
        `• ${sf.name} (${sf.category}): Con ${formatVnd(sf.balanceVnd)} | Giu cho ${formatVnd(sf.lockedPendingVnd)} | Da chi ${formatVnd(sf.spentVnd)}`,
      );
    }

    doc.moveDown(0.8);
    doc.fontSize(13).text('4. Xu huong Thu - Chi theo Thang (UTC+7)');
    doc.fontSize(10);
    for (const m of data.monthlyTrend) {
      doc.text(
        `• ${m.month}: Gop +${formatVnd(m.contributedVnd)} | Chi -${formatVnd(m.spentVnd)} | Net ${formatVnd(m.netVnd)}`,
      );
    }

    doc.moveDown(0.8);
    doc.fontSize(13).text(`5. So cai Giao dich & Doi chieu Stellar Testnet (${data.transactions.length} dong)`);
    doc.fontSize(9);
    for (const tx of data.transactions.slice(0, 60)) {
      const sign = tx.direction === 'CREDIT' ? '+' : '-';
      doc.text(
        `${tx.occurredAt.toISOString().slice(0, 16)} | ${tx.title} | ${sign}${formatVnd(tx.amountVnd)} | ${tx.status} | Actor: ${tx.actorName}`,
      );
      if (tx.txHash) {
        doc.fillColor('#2F6690').text(`   TxHash: ${tx.txHash} (Ledger: ${tx.ledgerSequence ?? 'N/A'})`);
        doc.fillColor('#25201C');
      }
    }

    doc.end();
  });
}

/**
 * Generates a multi-sheet Excel (.xlsx) workbook with exact integer VND values & Stellar Testnet verification hashes.
 */
export async function buildFinancialReportXlsx(data: ExportReportPayload): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'FamilyVault';
  wb.created = data.generatedAt;

  // Sheet 1: Tong quan
  const ws1 = wb.addWorksheet('TongQuan');
  ws1.columns = [
    { header: 'Chi tieu', key: 'metric', width: 38 },
    { header: 'Gia tri', key: 'value', width: 58 },
  ];
  ws1.addRows([
    { metric: 'Ten Quy gia dinh', value: data.vaultName },
    { metric: 'Vault ID', value: data.vaultId },
    { metric: 'Soroban Contract ID', value: data.sorobanContractId },
    { metric: 'Stellar Vault Public Key', value: data.stellarVaultPublicKey },
    { metric: 'Loai bao chung', value: data.backingType },
    { metric: 'Ngay xuat bao cao', value: data.generatedAt.toISOString() },
    { metric: 'Tong da dong gop (VND)', value: Number(data.overview.totalContributedVnd) },
    { metric: 'Tong da chi tieu (VND)', value: Number(data.overview.totalSpentVnd) },
    { metric: 'So du hien tai (VND)', value: Number(data.overview.currentBalanceVnd) },
    { metric: 'So du kha dung (VND)', value: Number(data.overview.availableVnd) },
    { metric: 'Dang giu cho cho duyet (VND)', value: Number(data.overview.lockedPendingVnd) },
  ]);

  // Sheet 2: Thanh vien & 5 Quy
  const ws2 = wb.addWorksheet('ThanhVienVaQuy');
  ws2.columns = [
    { header: 'Nhom', key: 'group', width: 18 },
    { header: 'Ten', key: 'name', width: 28 },
    { header: 'So du / Da gop (VND)', key: 'primaryVnd', width: 22 },
    { header: 'Da chi (VND)', key: 'spentVnd', width: 20 },
    { header: 'Ghi chu / Ty le', key: 'note', width: 28 },
  ];
  for (const m of data.memberContributions) {
    ws2.addRow({
      group: 'Thanh vien',
      name: m.fullName,
      primaryVnd: Number(m.totalVnd),
      spentVnd: 0,
      note: `${m.sharePct}% (${m.count} luot gop)`,
    });
  }
  for (const sf of data.subFundBreakdown) {
    ws2.addRow({
      group: 'Quy thanh phan',
      name: `${sf.name} (${sf.category})`,
      primaryVnd: Number(sf.balanceVnd),
      spentVnd: Number(sf.spentVnd),
      note: `Giu cho: ${sf.lockedPendingVnd} VND | Mac dinh: ${sf.defaultAllocationPct}%`,
    });
  }

  // Sheet 3: Lich su giao dich & TxHash
  const ws3 = wb.addWorksheet('LichSuVaTxHash');
  ws3.columns = [
    { header: 'Thoi gian (UTC)', key: 'occurredAt', width: 24 },
    { header: 'Loai', key: 'txType', width: 18 },
    { header: 'Chieu', key: 'direction', width: 10 },
    { header: 'So tien (VND)', key: 'amountVnd', width: 18 },
    { header: 'Trang thai', key: 'status', width: 14 },
    { header: 'Tieu de', key: 'title', width: 34 },
    { header: 'Nguoi thuc hien', key: 'actorName', width: 22 },
    { header: 'Quy', key: 'subFundName', width: 22 },
    { header: 'Stellar Tx Hash', key: 'txHash', width: 68 },
    { header: 'Ledger', key: 'ledgerSequence', width: 14 },
    { header: 'Explorer URL', key: 'explorerUrl', width: 60 },
  ];
  for (const t of data.transactions) {
    ws3.addRow({
      occurredAt: t.occurredAt.toISOString(),
      txType: t.txType,
      direction: t.direction,
      amountVnd: Number(t.amountVnd),
      status: t.status,
      title: t.title,
      actorName: t.actorName,
      subFundName: t.subFundName ?? '',
      txHash: t.txHash ?? '',
      ledgerSequence: t.ledgerSequence ?? '',
      explorerUrl: t.explorerUrl ?? '',
    });
  }

  const arrBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrBuf);
}
