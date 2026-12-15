import { describe, expect, it } from 'vitest'
import {
  composeCaptionWithLink,
  isValidHttpUrl,
  restoreLinksInText,
  suggestLinkRuleFromUrl,
} from './link-format'
import {
  CONTENT_MODES,
  linkFormatRuleSchema,
  POOL_STRATEGIES,
  poolAssignmentDto,
  poolDto,
  poolItemDto,
} from './pool.schema'

describe('suggestLinkRuleFromUrl', () => {
  it('tách domain và đoạn cố định trước slug cuối', () => {
    expect(
      suggestLinkRuleFromUrl('https://phim.sbs/article/ten-bai-viet'),
    ).toEqual({
      domain: 'phim.sbs',
      prefix: 'article',
      includeSubdomains: true,
    })
    expect(suggestLinkRuleFromUrl('https://share.google?q=ABC')).toEqual({
      domain: 'share.google',
      prefix: '?q=',
      includeSubdomains: true,
    })
  })

  it('bỏ www., xử lý nhiều segment hoặc không có prefix, và trả null khi URL không hợp lệ', () => {
    expect(
      suggestLinkRuleFromUrl('  https://www.Phim.SBS/news/tech/bai-1  '),
    ).toEqual({
      domain: 'phim.sbs',
      prefix: 'news/tech',
      includeSubdomains: true,
    })
    expect(suggestLinkRuleFromUrl('https://a.vn/single-slug')).toEqual({
      domain: 'a.vn',
      prefix: '',
      includeSubdomains: true,
    })
    expect(suggestLinkRuleFromUrl('ftp://a.vn/file')).toBeNull()
    expect(suggestLinkRuleFromUrl('not a url')).toBeNull()
  })
})

describe('restoreLinksInText', () => {
  it('dựng lại URL từ tên tệp bị lược dấu và khớp cả subdomain', () => {
    const rules = [
      { domain: 'phim.sbs', prefix: 'article', includeSubdomains: true },
    ]
    expect(
      restoreLinksInText('Phim hay httpsusa247.phim.sbsco-gai-nam-ay', rules),
    ).toBe('Phim hay https://usa247.phim.sbs/co-gai-nam-ay')
    expect(
      restoreLinksInText('Phim hay httpsphim.sbsarticleco-gai-nam-ay', rules),
    ).toBe('Phim hay https://phim.sbs/article/co-gai-nam-ay')
  })

  it('tôn trọng includeSubdomains=false, hỗ trợ prefix query ?q=, và giữ nguyên URL đã hợp lệ', () => {
    const noSub = [
      { domain: 'phim.sbs', prefix: 'article', includeSubdomains: false },
    ]
    expect(
      restoreLinksInText('Phim hay httpsusa247.phim.sbsco-gai-nam-ay', noSub),
    ).toBe('Phim hay httpsusa247.phim.sbsco-gai-nam-ay')
    expect(
      restoreLinksInText('Phim hay httpsphim.sbsarticleco-gai-nam-ay', noSub),
    ).toBe('Phim hay https://phim.sbs/article/co-gai-nam-ay')

    const queryRules = [
      { domain: 'share.google', prefix: '?q=', includeSubdomains: true },
    ]
    expect(restoreLinksInText('Xem httpsshare.googleq=ABC', queryRules)).toBe(
      'Xem https://share.google?q=ABC',
    )
    expect(
      restoreLinksInText(
        'Đã chuẩn https://phim.sbs/article/co-gai-nam-ay',
        noSub,
      ),
    ).toBe('Đã chuẩn https://phim.sbs/article/co-gai-nam-ay')
  })

  it('không khớp nhầm domain giả mạo ở tiền tố hoặc hậu tố và giữ nguyên văn bản thường', () => {
    const shopeeRules = [
      { domain: 'shopee.vn', prefix: '', includeSubdomains: true },
    ]
    expect(
      restoreLinksInText('Link giả https://evil-shopee.vn/a', shopeeRules),
    ).toBe('Link giả https://evil-shopee.vn/a')
    expect(
      restoreLinksInText('Link giả httpsevil-shopee.vn/a', shopeeRules),
    ).toBe('Link giả httpsevil-shopee.vn/a')
    expect(
      restoreLinksInText('Link giả httpsshopee.vn.evil.com/a', shopeeRules),
    ).toBe('Link giả httpsshopee.vn.evil.com/a')
    expect(
      restoreLinksInText('Link giả httpsshopee.vn.evil.com/item', shopeeRules),
    ).toBe('Link giả httpsshopee.vn.evil.com/item')
    expect(
      restoreLinksInText(
        'Văn bản thường không có liên kết nào cả.',
        shopeeRules,
      ),
    ).toBe('Văn bản thường không có liên kết nào cả.')
  })

  it('tách dấu câu cuối câu khỏi URL đã phục hồi kể cả khi không có slug', () => {
    const rules = [
      { domain: 'phim.sbs', prefix: 'article', includeSubdomains: true },
    ]
    expect(restoreLinksInText('Xem httpsphim.sbs.', rules)).toBe(
      'Xem https://phim.sbs.',
    )
    expect(restoreLinksInText('Xem (httpsphim.sbs)', rules)).toBe(
      'Xem (https://phim.sbs)',
    )
    expect(restoreLinksInText('Xem httpsphim.sbsarticle,', rules)).toBe(
      'Xem https://phim.sbs/article,',
    )
    expect(
      restoreLinksInText('Xem (httpsphim.sbsarticleco-gai-nam-ay)!', rules),
    ).toBe('Xem (https://phim.sbs/article/co-gai-nam-ay)!')
    expect(
      restoreLinksInText('Xem [httpsphim.sbs/article/post.html];', rules),
    ).toBe('Xem [https://phim.sbs/article/post.html];')
  })

  it('chọn đúng rule theo prefix khớp bất kể thứ tự rule cùng domain', () => {
    const articleRule = {
      domain: 'phim.sbs',
      prefix: 'article',
      includeSubdomains: true,
    }
    const videoRule = {
      domain: 'phim.sbs',
      prefix: 'video',
      includeSubdomains: true,
    }

    for (const orderedRules of [
      [articleRule, videoRule],
      [videoRule, articleRule],
    ]) {
      expect(
        restoreLinksInText(
          'Xem httpsphim.sbsvideo123 và httpsphim.sbsarticle456 và httpsphim.sbsother789',
          orderedRules,
        ),
      ).toBe(
        'Xem https://phim.sbs/video/123 và https://phim.sbs/article/456 và https://phim.sbs/other789',
      )
    }
  })

  it('chỉ phục hồi khi đứng ở đầu chuỗi, sau khoảng trắng hoặc dấu ngoặc mở; bỏ qua vị trí giữa token', () => {
    const rules = [
      { domain: 'phim.sbs', prefix: 'article', includeSubdomains: true },
    ]
    const midTokenCases = [
      'foo_httpsphim.sbsabc',
      'foo-httpsphim.sbsabc',
      'https://evil.com/?u=httpsphim.sbsabc',
      'https://evil.com/a.httpsphim.sbsabc',
      'cũhttpsphim.sbsabc',
    ]
    for (const input of midTokenCases) {
      expect(restoreLinksInText(input, rules)).toBe(input)
    }

    expect(restoreLinksInText('httpsphim.sbsabc', rules)).toBe(
      'https://phim.sbs/abc',
    )
    expect(restoreLinksInText('Xem httpsphim.sbsabc', rules)).toBe(
      'Xem https://phim.sbs/abc',
    )
    expect(restoreLinksInText('(httpsphim.sbs)', rules)).toBe(
      '(https://phim.sbs)',
    )
    expect(
      restoreLinksInText('[httpsphim.sbs/article/post.html];', rules),
    ).toBe('[https://phim.sbs/article/post.html];')
  })
})

describe('composeCaptionWithLink', () => {
  it('thay {link} tại chỗ hoặc chèn trước khối hashtag cuối', () => {
    expect(
      composeCaptionWithLink(
        'Áo đẹp {link} #thoitrang',
        'https://a.vn/1',
        false,
      ),
    ).toBe('Áo đẹp https://a.vn/1 #thoitrang')
    expect(
      composeCaptionWithLink(
        'Áo đẹp quá #thoitrang #sale',
        'https://a.vn/1',
        false,
      ),
    ).toBe('Áo đẹp quá\nhttps://a.vn/1\n#thoitrang #sale')
    expect(
      composeCaptionWithLink('Phim hay P1 #phim', 'https://a.vn/1', true),
    ).toBe('Phim hay P1 https://a.vn/1\n#phim')
  })

  it('xử lý khi thiếu link, không có hashtag, chỉ có hashtag, hoặc lặp {link}', () => {
    expect(composeCaptionWithLink('Áo đẹp', null, false)).toBe('Áo đẹp')
    expect(composeCaptionWithLink('Áo đẹp', 'https://a.vn/1', false)).toBe(
      'Áo đẹp\nhttps://a.vn/1',
    )
    expect(composeCaptionWithLink('Áo đẹp', 'https://a.vn/1', true)).toBe(
      'Áo đẹp https://a.vn/1',
    )
    expect(composeCaptionWithLink('#sale #hot', 'https://a.vn/1', false)).toBe(
      'https://a.vn/1\n#sale #hot',
    )
    expect(composeCaptionWithLink('', 'https://a.vn/1', false)).toBe(
      'https://a.vn/1',
    )
    expect(
      composeCaptionWithLink('{link} - {link}', 'https://a.vn/1', true),
    ).toBe('https://a.vn/1 - https://a.vn/1')
  })
})

describe('isValidHttpUrl', () => {
  it('nhận diện http/https hợp lệ và loại bỏ chuỗi sai', () => {
    expect(isValidHttpUrl('https://phim.sbs/article/1')).toBe(true)
    expect(isValidHttpUrl('  http://example.com?a=1  ')).toBe(true)
    expect(isValidHttpUrl('ftp://example.com')).toBe(false)
    expect(isValidHttpUrl('https://a.vn bad')).toBe(false)
    expect(isValidHttpUrl('khong-phai-link')).toBe(false)
    expect(isValidHttpUrl('')).toBe(false)
  })
})

describe('pool schemas (v1 backward compatibility + v2 fields)', () => {
  it('xuất đúng danh sách strategy & content mode', () => {
    expect(POOL_STRATEGIES).toEqual(['random', 'sequential'])
    expect(CONTENT_MODES).toEqual([
      'filename',
      'random',
      'sequential',
      'filename_link',
      'filename_link_inline',
    ])
  })

  it('parse được cả payload v1 lẫn payload v2 cho poolDto, poolItemDto, poolAssignmentDto', () => {
    expect(
      poolDto.parse({ id: 'p1', kind: 'caption', name: 'Kho A', itemCount: 2 }),
    ).toEqual({ id: 'p1', kind: 'caption', name: 'Kho A', itemCount: 2 })
    expect(
      poolDto.parse({
        id: 'p1',
        kind: 'caption',
        name: 'Kho A',
        strategy: 'sequential',
        linkedLinkPoolId: 'l1',
        itemCount: 2,
      }),
    ).toEqual({
      id: 'p1',
      kind: 'caption',
      name: 'Kho A',
      strategy: 'sequential',
      linkedLinkPoolId: 'l1',
      itemCount: 2,
    })

    expect(poolItemDto.parse({ id: 'i1', text: 'Xin chào' })).toEqual({
      id: 'i1',
      text: 'Xin chào',
    })
    expect(poolItemDto.parse({ id: 'i1', text: 'Xin chào', seq: 7 })).toEqual({
      id: 'i1',
      text: 'Xin chào',
      seq: 7,
    })

    expect(
      poolAssignmentDto.parse({
        ownerType: 'page',
        ownerId: 'pg1',
        kind: 'caption',
        poolId: 'p1',
      }),
    ).toEqual({
      ownerType: 'page',
      ownerId: 'pg1',
      kind: 'caption',
      poolId: 'p1',
    })
    expect(
      poolAssignmentDto.parse({
        ownerType: 'group',
        ownerId: 'g1',
        kind: 'caption',
        poolId: null,
        mode: 'filename_link_inline',
        linkPoolId: 'l1',
      }),
    ).toEqual({
      ownerType: 'group',
      ownerId: 'g1',
      kind: 'caption',
      poolId: null,
      mode: 'filename_link_inline',
      linkPoolId: 'l1',
    })

    expect(
      linkFormatRuleSchema.parse({
        domain: 'phim.sbs',
        prefix: 'article',
        includeSubdomains: true,
      }),
    ).toEqual({
      domain: 'phim.sbs',
      prefix: 'article',
      includeSubdomains: true,
    })
  })
})
