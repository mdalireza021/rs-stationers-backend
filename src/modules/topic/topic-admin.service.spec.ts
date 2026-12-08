import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_TOPICS } from './default-topics.js';
import type { Topic } from './schemas/topic.schema.js';
import {
  MAX_SENAME_ATTEMPTS,
  TopicAdminService,
} from './topic-admin.service.js';
import {
  DuplicateTopicError,
  type TopicRepository,
} from './topic.repository.js';

const topic = (change: Partial<Topic> = {}): Topic => ({
  topicId: 1,
  systemName: 'Help',
  title: 'Help',
  body: '',
  seName: 'help',
  published: true,
  includeInFooter: false,
  includeInTopMenu: false,
  displayOrder: 0,
  metaTitle: null,
  metaDescription: null,
  metaKeywords: null,
  system: false,
  ...change,
});

describe('TopicAdminService', () => {
  const topics = {
    findById: vi.fn<TopicRepository['findById']>(),
    findSeNameFamily: vi.fn<TopicRepository['findSeNameFamily']>(),
    findSystemNames: vi.fn<TopicRepository['findSystemNames']>(),
    create: vi.fn<TopicRepository['create']>(),
    replace: vi.fn<TopicRepository['replace']>(),
    deleteUnlessSystem: vi.fn<TopicRepository['deleteUnlessSystem']>(),
  };
  const service = new TopicAdminService(topics as unknown as TopicRepository);

  beforeEach(() => {
    vi.resetAllMocks();
    topics.findSeNameFamily.mockResolvedValue([]);
    topics.create.mockImplementation((input) =>
      Promise.resolve(topic({ ...input, topicId: 9 })),
    );
  });

  describe('create', () => {
    it('sanitizes the body and makes the seName from the title', async () => {
      topics.findSeNameFamily.mockResolvedValue(['help-faq', 'help-faq-2']);

      const created = await service.create({
        systemName: 'Faq',
        title: 'Help & FAQ',
        body: '<p>Hi<script>x()</script></p>',
      });

      expect(topics.findSeNameFamily).toHaveBeenCalledWith('help-faq', null);
      expect(topics.create).toHaveBeenCalledWith({
        systemName: 'Faq',
        title: 'Help & FAQ',
        body: '<p>Hi</p>',
        seName: 'help-faq-3',
        published: true,
        includeInFooter: false,
        includeInTopMenu: false,
        displayOrder: 0,
        metaTitle: null,
        metaDescription: null,
        metaKeywords: null,
        system: false,
      });
      expect(created).toMatchObject({ topicId: 9, seName: 'help-faq-3' });
    });

    it('tries the next seName when another topic takes it first', async () => {
      topics.findSeNameFamily
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(['help']);
      topics.create.mockRejectedValueOnce(
        new DuplicateTopicError('seName', 'help'),
      );

      await expect(
        service.create({ systemName: 'Help', title: 'Help' }),
      ).resolves.toMatchObject({ seName: 'help-2' });
      expect(topics.create).toHaveBeenCalledTimes(2);
    });

    it(`gives up after ${MAX_SENAME_ATTEMPTS} races`, async () => {
      topics.create.mockRejectedValue(
        new DuplicateTopicError('seName', 'help'),
      );

      await expect(
        service.create({ systemName: 'Help', title: 'Help' }),
      ).rejects.toThrow(ConflictException);
      expect(topics.create).toHaveBeenCalledTimes(MAX_SENAME_ATTEMPTS);
    });

    it('keeps a seName the administrator chose, refusing one that is taken', async () => {
      topics.create.mockRejectedValue(
        new DuplicateTopicError('seName', 'about'),
      );

      await expect(
        service.create({ systemName: 'Help', title: 'Help', seName: 'About' }),
      ).rejects.toMatchObject({
        response: { errors: ['Another topic has the seName about'] },
      });
      expect(topics.findSeNameFamily).not.toHaveBeenCalled();
      expect(topics.create).toHaveBeenCalledTimes(1);
    });

    it('refuses a seName without a letter or digit', async () => {
      await expect(
        service.create({ systemName: 'Help', title: '!!!' }),
      ).rejects.toThrow(BadRequestException);
      expect(topics.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('keeps the stored seName when the form has none', async () => {
      topics.findById.mockResolvedValue(topic({ seName: 'old-url' }));
      topics.replace.mockImplementation((topicId, input) =>
        Promise.resolve(topic({ ...input, topicId })),
      );

      await expect(
        service.update(1, { systemName: 'Help', title: 'New title' }),
      ).resolves.toMatchObject({ title: 'New title', seName: 'old-url' });
      expect(topics.replace).toHaveBeenCalledWith(
        1,
        expect.objectContaining({ seName: 'old-url' }),
      );
    });

    it('keeps the system name of a system topic', async () => {
      topics.findById.mockResolvedValue(
        topic({ systemName: 'AboutUs', system: true }),
      );

      await expect(
        service.update(1, { systemName: 'About', title: 'About' }),
      ).rejects.toThrow(ConflictException);
      expect(topics.replace).not.toHaveBeenCalled();
    });

    it('answers 404 for a topic deleted meanwhile', async () => {
      topics.findById.mockResolvedValue(topic());
      topics.replace.mockResolvedValue(null);

      await expect(
        service.update(1, { systemName: 'Help', title: 'Help' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('delete', () => {
    it('refuses a system topic', async () => {
      topics.findById.mockResolvedValue(topic({ system: true }));
      await expect(service.delete(1)).rejects.toThrow(ConflictException);
      expect(topics.deleteUnlessSystem).not.toHaveBeenCalled();
    });

    it('answers 404 for a topic deleted meanwhile', async () => {
      topics.findById.mockResolvedValue(topic());
      topics.deleteUnlessSystem.mockResolvedValue(false);
      await expect(service.delete(1)).rejects.toThrow(NotFoundException);
    });
  });

  describe('insertMissingDefaults', () => {
    it('adds the missing system topics, skipping ones added meanwhile', async () => {
      topics.findSystemNames.mockResolvedValue(['aboutus']);
      topics.create.mockImplementation((input) =>
        input.systemName === 'PrivacyInfo'
          ? Promise.reject(new DuplicateTopicError('systemName', 'PrivacyInfo'))
          : Promise.resolve(topic({ ...input })),
      );

      await expect(service.insertMissingDefaults()).resolves.toEqual([
        'ShippingInfo',
        'ReturnPolicy',
        'ConditionsOfUse',
      ]);
      expect(topics.findSystemNames).toHaveBeenCalledWith(
        DEFAULT_TOPICS.map((t) => t.systemName),
      );
      expect(topics.create).toHaveBeenCalledWith(
        expect.objectContaining({
          systemName: 'ShippingInfo',
          seName: 'shipping-information',
          includeInFooter: true,
          system: true,
        }),
      );
    });
  });
});
