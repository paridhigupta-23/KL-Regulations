import dotenv from 'dotenv';
import { vectorStore } from '../server/vectorStore.ts';

dotenv.config();

async function main() {
  const force = process.argv.includes('--force');
  const start = Date.now();
  const store = await vectorStore.ensureLoaded({ forceReingest: force });
  const elapsed = ((Date.now() - start) / 1000).toFixed(2);

  console.log('\n=== INGESTION COMPLETE ===');
  console.log(`Source PDF     : ${store.config.sourcePdf}`);
  console.log(`SHA-256        : ${store.config.pdfSha256.slice(0, 16)}...`);
  console.log(`Pages extracted: ${store.config.pageCount}`);
  console.log(`Tables parsed  : ${store.config.tableCount}`);
  console.log(`Total chunks   : ${store.config.chunkCount}`);
  console.log(`Embedding model: ${store.config.embeddingModel}`);
  console.log(`Elapsed        : ${elapsed}s`);

  const tableChunks = store.chunks.filter((c) => c.hasTable);
  console.log(`\nTable chunks (${tableChunks.length}):`);
  for (const tc of tableChunks) {
    console.log(`\n--- ${tc.id} | Printed Page ${tc.pageNumber} (PDF p.${tc.pdfPage}) | Section: ${tc.section} ---`);
    console.log(tc.text.slice(0, 500));
  }
}

main().catch((err) => {
  console.error('Ingestion failed:', err);
  process.exit(1);
});
