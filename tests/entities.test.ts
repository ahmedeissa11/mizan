import { describe, expect, it } from 'vitest';
import { analyzeEntities, findEntities } from '../lib/checks/entities';

const clean = 'النهارده نزلت السوق الصبح وجبت طماطم وخيار وبطاطس.';

describe('person names and addresses', () => {
  it('finds a two token name chain', () => {
    const hits = findEntities('كلمت محمد أحمد امبارح وقالي انه جاي بكرة الصبح');
    expect(hits.some((h) => h.type === 'person_name' && h.text.includes('محمد'))).toBe(true);
  });

  it('finds a name after an honorific', () => {
    const hits = findEntities('المهندس سامي رد عليا وقال تعالي');
    expect(hits[0]?.type).toBe('person_name');
    expect(hits[0]?.text).toContain('سامي');
  });

  it('finds an عبد compound name', () => {
    const hits = findEntities('ده كلام عبد الرحمن بن عوف رضي الله عنه');
    expect(hits.some((h) => h.type === 'person_name' && h.text.includes('عبد الرحمن'))).toBe(true);
  });

  it('does not flag an ambiguous single word used as a normal word', () => {
    expect(findEntities('علي فكرة المشروع ده حلو ومفيد جدا للناس')).toHaveLength(0);
  });

  it('finds a street address with a number', () => {
    const hits = findEntities('ساكن في 15 شارع الجيش، المنصورة');
    expect(hits.some((h) => h.type === 'address' && h.text.includes('شارع'))).toBe(true);
  });

  it('finds a district style address', () => {
    const hits = findEntities('العنوان: 12 شارع 9، المعادي');
    expect(hits.some((h) => h.type === 'address')).toBe(true);
  });

  it('scores a name as minor and an address as major', () => {
    const nameFindings = analyzeEntities('كلمت محمد أحمد امبارح').findings;
    expect(nameFindings.find((f) => f.code === 'pii.person_name')?.severity).toBe('minor');

    const addressFindings = analyzeEntities('ساكن في 15 شارع الجيش').findings;
    expect(addressFindings.find((f) => f.code === 'pii.address')?.severity).toBe('major');
  });

  it('does not treat a department or a title as an address', () => {
    expect(findEntities('الشركة أعلنت عن وظائف جديدة في قسم تحليل البيانات، والتقديم مفتوح')).toHaveLength(0);
    expect(findEntities('عنوان المقال عن الاقتصاد المصري في 2026')).toHaveLength(0);
    expect(findEntities('هو حي وبيشتغل في السوق كل يوم')).toHaveLength(0);
  });

  it('keeps a clean row clean', () => {
    expect(analyzeEntities(clean).findings).toHaveLength(0);
  });

  it('reports spans that point at the matched text', () => {
    const text = 'ساكن في 15 شارع الجيش، المنصورة';
    const hit = findEntities(text).find((h) => h.type === 'address');
    expect(hit).toBeDefined();
    expect(text.slice(hit!.start, hit!.end)).toBe(hit!.text);
  });
});
