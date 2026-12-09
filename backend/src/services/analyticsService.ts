import { Types } from "mongoose";
import { analyticsRepository } from "../repositories/analyticsRepository";

export const analyticsService = {
  async getAdminAnalytics() {
    return analyticsRepository.getAdminAnalytics();
  },

  async getDepartmentAnalytics(departmentId: string) {
    return analyticsRepository.getDepartmentAnalytics(new Types.ObjectId(departmentId));
  },

  async getCitizenAnalytics(citizenId: string) {
    return analyticsRepository.getCitizenAnalytics(new Types.ObjectId(citizenId));
  },
};
