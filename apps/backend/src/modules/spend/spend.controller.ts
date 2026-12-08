import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';
import { CreateSpendRequestDto, RejectSpendDto, VoteSpendDto } from './spend.dto';
import { SpendService } from './spend.service';

@ApiTags('Spend & Approvals')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, VaultMemberGuard)
@Controller('vaults/:vaultId/spend-requests')
export class SpendController {
  constructor(private readonly spendService: SpendService) {}

  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4 key' })
  @ApiOperation({ summary: 'Submit spend / emergency spend request (4-tier approval + reservation)' })
  create(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Headers('x-reauth-token') reauthHeader: string | undefined,
    @Body() dto: CreateSpendRequestDto,
  ) {
    return this.spendService.createSpendRequest(
      user.sub,
      vaultId,
      idempotencyKey,
      dto,
      reauthHeader,
    );
  }

  @Get()
  @ApiQuery({
    name: 'tab',
    required: false,
    enum: ['all', 'need_my_approval', 'my_requests', 'pending', 'confirmed', 'rejected', 'expired'],
  })
  @ApiOperation({ summary: 'List spend requests filtered by approval tab (lazily settles expired)' })
  list(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Query('tab') tab?: string,
  ) {
    return this.spendService.listSpendRequests(vaultId, user.sub, tab);
  }

  @Get(':requestId')
  @ApiOperation({ summary: 'Get spend request detail, vote roster, rules snapshot & blockchain status' })
  detail(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.spendService.getSpendRequestDetail(vaultId, requestId);
  }

  @Post(':requestId/approve')
  @ApiOperation({ summary: 'Approve a pending spend request and execute disbursement once quorum met' })
  approve(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Headers('x-reauth-token') reauthHeader: string | undefined,
    @Body() dto: VoteSpendDto,
  ) {
    return this.spendService.approveSpendRequest(user.sub, vaultId, requestId, dto, reauthHeader);
  }

  @Post(':requestId/reject')
  @ApiOperation({ summary: 'Reject a pending spend request (early rejection when quorum impossible)' })
  reject(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Body() dto: RejectSpendDto,
  ) {
    return this.spendService.rejectSpendRequest(user.sub, vaultId, requestId, dto);
  }

  @Post(':requestId/cancel')
  @ApiOperation({ summary: 'Cancel own pending spend request and release balance reservation' })
  cancel(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.spendService.cancelSpendRequest(user.sub, vaultId, requestId);
  }

  @Post(':requestId/execute')
  @ApiOperation({ summary: 'Retry or execute an already APPROVED spend request on Soroban' })
  execute(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('requestId', ParseUUIDPipe) requestId: string,
  ) {
    return this.spendService.executeApprovedSpend(user.sub, vaultId, requestId);
  }
}

