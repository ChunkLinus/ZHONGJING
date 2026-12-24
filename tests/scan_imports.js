import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const scriptsDir = path.resolve(rootDir, 'scripts');
const reportsDir = path.resolve(rootDir, 'test_reports');

if (!fs.existsSync(reportsDir)) {
    fs.mkdirSync(reportsDir, { recursive: true });
}

function getAllJsFiles(dir) {
    let results = [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            results = results.concat(getAllJsFiles(fullPath));
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
            results.push(fullPath);
        }
    }
    return results;
}

const jsFiles = getAllJsFiles(scriptsDir);
console.log(`[Import Audit] Scanning ${jsFiles.length} JavaScript files under scripts/...`);

const issues = [];
const colorViolations = [];
let totalImportsChecked = 0;

for (const filePath of jsFiles) {
    const relFile = path.relative(rootDir, filePath).replace(/\\/g, '/');
    const rawContent = fs.readFileSync(filePath, 'utf8');
    // Strip comments to only analyze active code
    const content = rawContent
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '');

    // Rule 1: neoSphere Color constraint
    // Check if Color is imported from sphere-runtime
    const colorImportRegex = /import\s+[^;]*\bColor\b[^;]*from\s+['"]sphere-runtime['"]/g;
    if (colorImportRegex.test(content)) {
        colorViolations.push({
            file: relFile,
            error: "Color must not be imported from sphere-runtime (it is a built-in global class in neoSphere)"
        });
    }

    // Rule 2: ES6 module resolution
    const importRegex = /(?:import|export)\s+(?:(?:(?:\w+|\{[^}]*\}|\*\s+as\s+\w+)\s+from\s+)?['"]([^'"]+)['"])/g;
    let match;
    while ((match = importRegex.exec(content)) !== null) {
        const target = match[1];
        totalImportsChecked++;

        // Built-ins or external
        if (target === 'sphere-runtime' || target.startsWith('http')) {
            continue;
        }

        let resolvedPath;
        if (target.startsWith('@/')) {
            resolvedPath = path.resolve(rootDir, target.slice(2));
        } else if (target.startsWith('~/')) {
            // User home directory path, skip physical check
            continue;
        } else {
            resolvedPath = path.resolve(path.dirname(filePath), target);
        }

        if (!fs.existsSync(resolvedPath)) {
            issues.push({
                file: relFile,
                importPath: target,
                resolvedPath: path.relative(rootDir, resolvedPath).replace(/\\/g, '/'),
                error: 'Unresolved import: target file does not exist'
            });
        }
    }
}

const auditResult = {
    timestamp: new Date().toISOString(),
    totalFilesScanned: jsFiles.length,
    totalImportsChecked,
    colorViolations,
    unresolvedImports: issues,
    passed: (colorViolations.length === 0 && issues.length === 0)
};

const reportPath = path.join(reportsDir, 'import_audit.json');
fs.writeFileSync(reportPath, JSON.stringify(auditResult, null, 2), 'utf8');

console.log(`[Import Audit] Finished.`);
console.log(`- Files scanned: ${jsFiles.length}`);
console.log(`- Imports checked: ${totalImportsChecked}`);
console.log(`- Color violations: ${colorViolations.length}`);
console.log(`- Unresolved imports: ${issues.length}`);
console.log(`- Report saved to: ${path.relative(rootDir, reportPath).replace(/\\/g, '/')}`);

if (!auditResult.passed) {
    console.error('Audit FAILED with errors:');
    if (colorViolations.length > 0) console.error('Color Violations:', colorViolations);
    if (issues.length > 0) console.error('Unresolved Imports:', issues);
    process.exit(1);
} else {
    console.log('Import path checks passed (not a runtime symbol check).');
    process.exit(0);
}
