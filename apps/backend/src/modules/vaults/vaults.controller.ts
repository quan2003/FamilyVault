import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import {
  RequireVaultPermissions,
  VaultMemberGuard,
} from '../../common/guards/vault-member.guard';
import {
  CreateInvitationDto,
  CreateVaultDto,
  JoinVaultDto,
  UpdateMemberPermissionsDto,
  UpdateSubFundDto,
} from './vaults.dto';
import { VaultsService } from './vaults.service';

@ApiTags('Vaults & Members')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('vaults')
export class VaultsController {
  constructor(private readonly vaultsService: VaultsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new Family Vault with 5 sub-funds and Soroban initialization' })
  createVault(@CurrentUser() user: JwtUserPayload, @Body() dto: CreateVaultDto) {
    return this.vaultsService.createVault(user.sub, dto);
  }

  @Get()
  @ApiOperation({ summary: 'List active Family Vaults belonging to authenticated user' })
  listVaults(@CurrentUser() user: JwtUserPayload) {
    return this.vaultsService.listUserVaults(user.sub);
  }

  @Get('invitations/:inviteCode/preview')
  @ApiOperation({ summary: 'Preview Family Vault details for an invitation code' })
  previewInvitation(@Param('inviteCode') inviteCode: string) {
    return this.vaultsService.previewInvitation(inviteCode);
  }

  @Post('join')
  @ApiOperation({ summary: 'Join a Family Vault using an active invitation code' })
  joinVault(@CurrentUser() user: JwtUserPayload, @Body() dto: JoinVaultDto) {
    return this.vaultsService.joinVault(user.sub, dto);
  }

  @Get(':vaultId/summary')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({ summary: 'Get Family Vault dashboard summary (balances, sub-funds, activities)' })
  getSummary(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
  ) {
    return this.vaultsService.getVaultSummary(user.sub, vaultId);
  }

  @Get(':vaultId/sub-funds/:subFundId')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({ summary: 'Get Sub-fund detail, targets, limits, allowed spenders and recent txs' })
  getSubFundDetail(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('subFundId', ParseUUIDPipe) subFundId: string,
  ) {
    return this.vaultsService.getSubFundDetail(vaultId, subFundId);
  }

  @Patch(':vaultId/sub-funds/:subFundId')
  @UseGuards(VaultMemberGuard)
  @RequireVaultPermissions('canManageMembers')
  @ApiOperation({ summary: 'Update sub-fund financial target or activation status' })
  updateSubFund(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('subFundId', ParseUUIDPipe) subFundId: string,
    @Body() dto: UpdateSubFundDto,
  ) {
    return this.vaultsService.updateSubFundConfig(user.sub, vaultId, subFundId, dto);
  }

  @Post(':vaultId/invitations')
  @UseGuards(VaultMemberGuard)
  @RequireVaultPermissions('canManageMembers')
  @ApiOperation({ summary: 'Create a family invitation code and QR payload' })
  createInvitation(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Body() dto: CreateInvitationDto,
  ) {
    return this.vaultsService.createInvitation(user.sub, vaultId, dto);
  }

  @Get(':vaultId/invitations')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({ summary: 'List family invitations' })
  listInvitations(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    return this.vaultsService.listInvitations(vaultId);
  }

  @Delete(':vaultId/invitations/:invitationId')
  @UseGuards(VaultMemberGuard)
  @RequireVaultPermissions('canManageMembers')
  @ApiOperation({ summary: 'Revoke a pending family invitation' })
  revokeInvitation(
    @CurrentUser() user: JwtUserPayload,
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
  ) {
    return this.vaultsService.revokeInvitation(user.sub, vaultId, invitationId);
  }

  @Get(':vaultId/members')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({ summary: 'List vault members, permissions, residency info & pending invites' })
  listMembers(@Param('vaultId', ParseUUIDPipe) vaultId: string) {
    return this.vaultsService.listMembers(vaultId);
  }

  @Patch(':vaultId/members/:memberId/permissions')
  @UseGuards(VaultMemberGuard)
  @ApiOperation({
    summary: 'Blocked in Phase 2: permission changes require Phase 3 100% consensus proposal',
  })
  updateMemberPermissions(@Body() _dto: UpdateMemberPermissionsDto) {
    return this.vaultsService.rejectDirectPermissionShortcut();
  }
}

