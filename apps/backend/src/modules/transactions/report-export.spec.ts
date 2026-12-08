import * as ExcelJS from 'exceljs';
import {
  buildFinancialReportPdf,
  buildFinancialReportXlsx,
  ExportReportPayload,
} from './report-export.helper';

describe('Financial Report Export (PDF & XLSX — API-RPT-02)', () => {
  const samplePayload: ExportReportPayload = {
    vaultName: 'Quỹ Gia Đình Test',
    vaultId: '11111111-1111-4111-8111-111111111111',
    stellarVaultPublicKey: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
    sorobanContractId: 'CC4OQPIPQB6X6TO6SOWH7UJ4JLFZF7A7TOH6NALS2FEYEL6LQBYJAZWO',
    backingType: 'ONCHAIN_FVND_BACKED',
    generatedAt: new Date('2026-12-08T06:00:00Z'),
    months: 3,
    overview: {
      totalContributedVnd: '20000000',
      totalSpentVnd: '7000001',
      currentBalanceVnd: '12999999',
      lockedPendingVnd: '0',
      availableVnd: '12999999',
      contributionCount: 2,
      spendCount: 4,
    },
    memberContributions: [
      { fullName: 'Anh Minh', totalVnd: '20000000', count: 2, sharePct: 100 },
    ],
    subFundBreakdown: [
      {
        name: 'Sinh hoạt',
        category: 'LIVING',
        balanceVnd: '4999999',
        lockedPendingVnd: '0',
        spentVnd: '6000001',
        defaultAllocationPct: 50,
      },
    ],
    monthlyTrend: [
      {
        month: '2026-12',
        contributedVnd: '20000000',
        spentVnd: '7000001',
        netVnd: '12999999',
      },
    ],
    transactions: [
      {
        occurredAt: new Date('2026-12-08T05:00:00Z'),
        title: 'Đóng góp quỹ gia đình',
        txType: 'CONTRIBUTION',
        direction: 'CREDIT',
        amountVnd: '20000000',
        status: 'CONFIRMED',
        actorName: 'Anh Minh',
        subFundName: 'Sinh hoạt',
        txHash: '575c3a82f22257cae1c3e58b62435ef99753bc53f9b5ed04956bd4763505a71c',
        ledgerSequence: '6123456',
        explorerUrl:
          'https://stellar.expert/explorer/testnet/tx/575c3a82f22257cae1c3e58b62435ef99753bc53f9b5ed04956bd4763505a71c',
      },
    ],
  };

  it('builds a valid non-empty PDF binary (%PDF-) containing report metrics', async () => {
    const pdfBuf = await buildFinancialReportPdf(samplePayload);
    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.byteLength).toBeGreaterThan(1500);
    expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('builds a valid 3-sheet XLSX workbook preserving exact VND & Stellar txHash', async () => {
    const xlsxBuf = await buildFinancialReportXlsx(samplePayload);
    expect(Buffer.isBuffer(xlsxBuf)).toBe(true);
    expect(xlsxBuf.subarray(0, 2).toString('ascii')).toBe('PK');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuf as unknown as ExcelJS.Buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'TongQuan',
      'ThanhVienVaQuy',
      'LichSuVaTxHash',
    ]);

    const txSheet = wb.getWorksheet('LichSuVaTxHash')!;
    const row2 = txSheet.getRow(2);
    expect(row2.getCell(4).value).toBe(20000000);
    expect(row2.getCell(9).value).toBe(
      '575c3a82f22257cae1c3e58b62435ef99753bc53f9b5ed04956bd4763505a71c',
    );
  });
});

